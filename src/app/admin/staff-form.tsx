'use client';
import {useState} from 'react';
import PasswordField from '../../components/password-field';
import {meetsPasswordPolicy} from '../../lib/admin/password-policy.mjs';
import CountryPhoneInput from '../../components/country-phone-input';
type Row=Record<string,unknown>;
export default function StaffForm({data,roles,editing,disabled,set}:{data:Row;roles:Row[];editing:boolean;disabled:boolean;set:(k:string,v:unknown)=>void}){
 const [generation,resetVisibility]=useState(0);const v=(k:string)=>String(data[k]??'');
 function generate(){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let candidate:string;
  do{candidate=Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>alphabet[n&63]).join('')}while(!meetsPasswordPolicy(candidate));
  resetVisibility(n=>n+1);set('password',candidate);
 }
 return <fieldset disabled={disabled} className="iam-staff-form"><legend>{data.qa_account?'QA account':'Internal staff'}</legend>
 <fieldset><legend>Personal information</legend><label>Display name<input required maxLength={100} value={v('display_name')} onChange={e=>set('display_name',e.target.value)}/></label></fieldset>
 <fieldset><legend>Contact information</legend><label>Email address<input type="email" required value={v('email')} onChange={e=>set('email',e.target.value)}/></label><CountryPhoneInput residence={!editing?'India':undefined} value={v('mobile_e164')} onChange={v=>set('mobile_e164',v)}/></fieldset>
 <fieldset><legend>Account & role assignment</legend><label>Username (optional)<input value={v('username')} onChange={e=>set('username',e.target.value)}/></label><label>Role<select required value={v('role_id')} onChange={e=>set('role_id',e.target.value)}><option value="">Choose role</option>{roles.map(r=><option key={String(r.id)} value={String(r.id)}>{String(r.name)}</option>)}</select></label></fieldset>
 <fieldset><legend>Credentials</legend>
  <PasswordField key={generation} label={editing?'Replacement password':'Temporary password'} newCredential required={!editing} value={v('password')} onChange={e=>set('password',e.target.value)}/>
  {editing&&<small>Leave blank to keep the current password.</small>}
  <button type="button" onClick={generate}>Generate password</button>
 </fieldset>
 <fieldset><legend>Lifecycle</legend><label>Status<select value={v('lifecycle')} onChange={e=>set('lifecycle',e.target.value)}>{['invited','active','suspended','deactivated'].map(s=><option key={s}>{s}</option>)}</select></label><small>No invitation email is sent.</small></fieldset></fieldset>;
}