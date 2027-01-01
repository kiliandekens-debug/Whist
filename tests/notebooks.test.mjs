import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

// A real Postgres with just enough of Supabase around it: its roles, and the account of whoever asks.
export async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to public;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz default now(), is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;`);
  const sql = name => readFile(new URL("../supabase/" + name + ".sql", import.meta.url), "utf8");
  for (const name of ["whist-storage", "whist-auth", "whist-share"]) await db.exec(await sql(name));
  await db.exec(`insert into auth.users (email) values ('first@example.com');
    insert into whist_account_access values ('first@example.com', 'old-owner');
    insert into whist_state values ('old-owner', 7, '{"history":[],"groups":[]}');
    insert into whist_share (owner_id, token) values ('old-owner', repeat('a', 64));`);
  await db.exec(await sql("whist-notebooks"));
  const user = async email => (await db.query("insert into auth.users (email) values ($1) returning id", [email])).rows[0].id;
  // Runs one function as the application would, with no other right than a signed-in person's.
  const as = (id, role = "authenticated") => async (name, ...values) => db.transaction(async tx => {
    await tx.query("select set_config('test.user', $1, true)", [id ?? ""]);
    await tx.exec("set local role " + role);
    return (await tx.query(`select public.${name}(${values.map((_, index) => "$" + (index + 1)).join(",")}) as value`, values)).rows[0].value;
  });
  const first = (await db.query("select id from auth.users")).rows[0].id;
  return {db, user, as, first};
}
// Starting Postgres takes seconds, so the tests share one and each brings its own people.
let shared;
const open = () => shared ??= database();
const count = async (db, table, where = "true") => Number((await db.query(`select count(*) from ${table} where ${where}`)).rows[0].count);

test("the notebook that existed keeps its games, its owner and its follow link", async () => {
  const {as, first} = await open();
  assert.deepEqual(await as(first)("whist_notebooks"), [{id:"old-owner", name:"Mon carnet", owner:true, members:1}]);
  assert.equal(await as(first)("whist_follow_link", "old-owner"), "a".repeat(64));
  assert.equal((await as(null, "anon")("whist_shared", "a".repeat(64))).revision, 7);
});

test("a group is created, shared with a code, and closed to everyone else", async () => {
  const {user, as} = await open();
  const [anna, ben, carl] = [as(await user("a@x.be")), as(await user("b@x.be")), as(await user("c@x.be"))];
  const id = await anna("whist_create_notebook", " Mardis ", "Anna");
  const code = await anna("whist_invite", id);
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(await anna("whist_invite", id), code);
  assert.equal(await as(null, "anon")("whist_invitation", code.toLowerCase()), "Mardis");
  assert.equal(await ben("whist_join", code, "Ben"), id);
  assert.equal(await ben("whist_join", code, "Ben"), id);
  assert.deepEqual((await ben("whist_members", id)).map(({name, owner, me}) => [name, owner, me]), [["Anna", true, false], ["Ben", false, true]]);
  for (const name of ["whist_members", "whist_invite", "whist_leave", "whist_follow_link", "whist_delete_notebook"]) {
    await assert.rejects(carl(name, id), /not_member/, name);
  }
  await assert.rejects(ben("whist_rename_notebook", id, "Pris"), /not_owner/);
  await assert.rejects(ben("whist_invite", id, true), /not_owner/);
  await assert.rejects(ben("whist_delete_notebook", id), /not_owner/);
  await assert.rejects(carl("whist_join", "AAAAAAAA", "Carl"), /invitation/);
});

test("nobody reaches the tables or the internal functions, and a stranger has no account", async () => {
  const {db, user, as, first} = await open();
  const id = await user("a@x.be");
  for (const table of ["whist_notebook", "whist_member", "whist_blocked", "whist_state"]) {
    await assert.rejects(db.transaction(async tx => { await tx.exec("set local role authenticated"); await tx.query("select * from public." + table); }), /permission denied/);
  }
  await assert.rejects(as(id)("whist_drop_notebook", "old-owner"), /permission denied/);
  await assert.rejects(as(id)("whist_remove_from", "old-owner", first), /permission denied/);
  await assert.rejects(as(id, "anon")("whist_notebooks"), /permission denied/);
  await assert.rejects(as(null)("whist_notebooks"), /session/);
  await db.query("update auth.users set email_confirmed_at = null where id = $1", [id]);
  await assert.rejects(as(id)("whist_create_notebook", "Test", "A"), /session/);
});

test("someone removed loses the old links, and someone blocked cannot come back", async () => {
  const {user, as} = await open();
  const [annaId, benId] = [await user("a@x.be"), await user("b@x.be")];
  const [anna, ben] = [as(annaId), as(benId)];
  const id = await anna("whist_create_notebook", "Mardis", "Anna");
  const code = await anna("whist_invite", id);
  const follow = await anna("whist_follow_link", id, "create");
  await ben("whist_join", code, "Ben");
  await anna("whist_remove_member", id, benId);
  assert.deepEqual(await ben("whist_notebooks"), []);
  assert.equal(await as(null, "anon")("whist_shared", follow), null);
  await assert.rejects(ben("whist_join", code, "Ben"), /invitation/);
  await ben("whist_join", await anna("whist_invite", id), "Ben");
  await anna("whist_remove_member", id, benId, true);
  await assert.rejects(ben("whist_join", await anna("whist_invite", id), "Ben"), /invitation/);
  await assert.rejects(anna("whist_remove_member", id, annaId), /self/);
});

test("an owner who leaves hands the notebook over, and the last one out deletes it", async () => {
  const {db, user, as} = await open();
  const [anna, ben] = [as(await user("a@x.be")), as(await user("b@x.be"))];
  const id = await anna("whist_create_notebook", "Mardis", "Anna");
  await ben("whist_join", await anna("whist_invite", id), "Ben");
  await db.query("insert into whist_state values ($1, 1, '{}'), ($1 || '_preview', 1, '{}')", [id]);
  await anna("whist_leave", id);
  assert.equal((await ben("whist_notebooks"))[0].owner, true);
  await ben("whist_leave", id);
  assert.equal(await count(db, "whist_state", `owner_id like '${id}%'`), 0);
  assert.equal(await count(db, "whist_notebook", `id = '${id}'`), 0);
});

test("deleting an account erases it, and only the notebooks nobody else uses", async () => {
  const {db, user, as, first} = await open();
  const ben = as(await user("b@x.be"));
  const shared = await as(first)("whist_create_notebook", "Mardis", "Anna");
  await ben("whist_join", await as(first)("whist_invite", shared), "Ben");
  await as(first)("whist_delete_account");
  assert.equal(await count(db, "auth.users", "email = 'first@example.com'"), 0);
  assert.equal(await count(db, "whist_account_access"), 0);
  assert.equal(await count(db, "whist_state"), 0);
  assert.equal(await count(db, "whist_share"), 0);
  assert.deepEqual(await ben("whist_notebooks"), [{id:shared, name:"Mardis", owner:true, members:1}]);
});
