import {readServerMedicalIndex} from '../amity-medical-server';
import {scriptCoverage} from '../amity-language';
import {getPersonality} from './amity-personality-db';
import type {PoolClient} from 'pg';
let cached:{index:object;rows:ReturnType<typeof scriptCoverage>}|null=null;
export async function languageOverview(c:PoolClient){const index=await readServerMedicalIndex();if(index&&cached?.index!==index)cached={index,rows:scriptCoverage(index.terms)};const p=await getPersonality(c);return {available:!!index,total:index?Object.keys(index.terms).length:null,rows:index?cached?.rows??[]:[],language:p?.language??null};}
