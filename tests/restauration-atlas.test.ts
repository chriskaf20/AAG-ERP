import { test } from "node:test"
import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { construireRestauration } from "../outils/restauration-atlas"

test("restauration : rejoue dossier/client et annule une reprise orpheline", async () => {
  const db = new PGlite()
  try {
    await db.exec("create table clients(id text primary key); create table dossiers(id text primary key,client_id text references clients(id));")
    const archive = { "public.clients": [{ id: "c1" }], "public.dossiers": [{ id: "d1", client_id: "c1" }] }
    await db.exec(construireRestauration(archive).sql)
    assert.equal((await db.query("select d.id from dossiers d join clients c on c.id=d.client_id")).rows.length,1)
    const mauvais = { "public.dossiers": [{ id: "d2", client_id: "absent" }] }
    await assert.rejects(db.exec(construireRestauration(mauvais).sql), /clé étrangère/)
    await db.exec("rollback")
    assert.equal((await db.query("select * from dossiers")).rows.length,1)
    await assert.rejects(db.exec(construireRestauration({"public.clients":[]},{remplacer:true}).sql),/clé étrangère/)
    await db.exec("rollback")
    assert.equal((await db.query("select * from clients")).rows.length,1)
    assert.throws(()=>construireRestauration({"public.bad;sql":[]}))
  } finally { await db.close() }
})
