import type {Card,Copy,Credit} from './clinical';

export type BulkRow=Card&{revision:string;credit:Credit;copy:Copy;verified:boolean;actions:string[];requirements:string[];blocked:boolean;publishedOn:string};
export function manifest(rows:BulkRow[]){
 return rows.map(r=>`${r.path}|${r.revision}`).sort().join('\n');
}