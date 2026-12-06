import Database from 'better-sqlite3';
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';

// All persistent data lives under DATA_DIR: repairproof.db (SQLite), photos/ (private images), jwt.secret.
export const dataDir=path.resolve(process.env.DATA_DIR||'./data');
export const photoDir=path.join(dataDir,'photos');
export const backupDir=path.join(dataDir,'backups');
mkdirSync(photoDir,{recursive:true});
export const db=new Database(path.join(dataDir,'repairproof.db'));
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('busy_timeout = 5000');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,pass_hash TEXT NOT NULL,ver INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reset_tokens(hash TEXT PRIMARY KEY,uid TEXT NOT NULL,expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shops(uid TEXT PRIMARY KEY,data TEXT NOT NULL,deleting INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,uid TEXT NOT NULL,created_at TEXT NOT NULL,status TEXT NOT NULL,search TEXT NOT NULL,data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS tickets_by_shop ON tickets(uid,created_at DESC);
CREATE TABLE IF NOT EXISTS secrets(ticket_id TEXT PRIMARY KEY,hash TEXT NOT NULL,attempts INTEGER NOT NULL,locked_until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS commands(uid TEXT NOT NULL,id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL,at TEXT NOT NULL,PRIMARY KEY(uid,id));
CREATE TABLE IF NOT EXISTS uploads(uid TEXT NOT NULL,id TEXT NOT NULL,path TEXT NOT NULL,hash TEXT NOT NULL,created_at TEXT NOT NULL,consumed INTEGER NOT NULL DEFAULT 0,deleting INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(uid,id));
CREATE TABLE IF NOT EXISTS counters(uid TEXT PRIMARY KEY,value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS access(hash TEXT PRIMARY KEY,uid TEXT NOT NULL,ticket_id TEXT NOT NULL,scope TEXT NOT NULL,epoch INTEGER NOT NULL,expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS access_by_shop ON access(uid);
CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY,window INTEGER NOT NULL,count INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deletion_requests(uid TEXT PRIMARY KEY,requested_at TEXT NOT NULL,purge_after TEXT NOT NULL);
`);

export function one<T=any>(sql:string,...params:unknown[]):T|undefined{return db.prepare(sql).get(...params) as T|undefined;}
export function all<T=any>(sql:string,...params:unknown[]):T[]{return db.prepare(sql).all(...params) as T[];}
export function run(sql:string,...params:unknown[]){return db.prepare(sql).run(...params);}

// Signing key for login tokens. Set JWT_SECRET to override; otherwise one is generated once and kept in DATA_DIR.
export function jwtSecret():Buffer{
 if(process.env.JWT_SECRET&&process.env.JWT_SECRET.length>=32)return Buffer.from(process.env.JWT_SECRET);
 const file=path.join(dataDir,'jwt.secret');
 if(!existsSync(file))writeFileSync(file,randomBytes(48).toString('base64url'),{mode:0o600});
 return Buffer.from(readFileSync(file,'utf8').trim());
}
