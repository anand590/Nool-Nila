import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function database() {
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  for(const file of ['schema.sql','admin-migration.sql','catalog-migration.sql','inventory.sql','migrations/0001_access.sql','migrations/0002_system_policy.sql','migrations/0003_operations.sql','migrations/0004_reports.sql','migrations/0005_worker_credentials.sql','migrations/0006_shop.sql'])
    sqlite.exec(readFileSync(new URL('../'+file,import.meta.url),'utf8'));
  class Statement {
    constructor(sql,args=[]){this.sql=sql;this.args=args;}
    bind(...args){return new Statement(this.sql,args.map(x=>x===undefined?null:x instanceof ArrayBuffer?new Uint8Array(x):x));}
    async first(){return sqlite.prepare(this.sql).get(...this.args) || null;}
    async all(){return {results:sqlite.prepare(this.sql).all(...this.args)};}
    async run(){const r=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:Number(r.changes)}};}
  }
  return {sqlite,prepare:sql=>new Statement(sql),async batch(statements){
    sqlite.exec('BEGIN');
    try {const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results;}
    catch(e){sqlite.exec('ROLLBACK');throw e;}
  }};
}
