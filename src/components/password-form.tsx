'use client';
import {cloneElement,Fragment,isValidElement,type ReactNode,type ComponentPropsWithoutRef} from 'react';
import PasswordField from './password-field';

// Adapt only native controls in the supplied JSX. Never inspect custom components,
// rendered DOM, or other forms on the page.
type Input=ComponentPropsWithoutRef<'input'> & {value?:string};
function passwordInput(node:ReactNode):Input|undefined{
 if(Array.isArray(node)){
  for(const item of node){const input=passwordInput(item);if(input)return input}
 }else if(isValidElement<Input>(node)){
  if(node.type==='input'&&node.props.type==='password')return node.props;
  if(node.type===Fragment)return passwordInput(node.props.children);
 }
}

export default function PasswordForm({children,newCredential=false,label='Current password'}:{children:ReactNode;newCredential?:boolean;label?:string}){
 function visit(node:ReactNode):ReactNode{
  if(Array.isArray(node))return node.map(child=>{
   // An explicit sibling label is supplied again by PasswordField.
   if(isValidElement<{htmlFor?:string}>(child)&&child.type==='label'&&child.props.htmlFor){
    const id=child.props.htmlFor;
    if(node.some(item=>isValidElement<Input>(item)&&item.type==='input'&&item.props.type==='password'&&item.props.id===id))return null;
   }
   return visit(child);
  });
  if(!isValidElement<{children?:ReactNode}>(node)||(typeof node.type!=='string'&&node.type!==Fragment))return node;
  const content=node.props.children;
  const input=node.type==='label'?passwordInput(content):node.type==='input'?passwordInput(node):undefined;
  if(input){
   const {type,minLength,maxLength,autoComplete,...attributes}=input;
   const title=newCredential?(input.required?'Temporary password':'Replacement password (blank keeps current)'):label;
   return <PasswordField key={node.key} {...attributes} label={title} newCredential={newCredential}
    {...(newCredential?{}:{minLength,autoComplete:autoComplete??'current-password',maxLength})}/>;
  }
  if(!content||typeof content==='string')return node;
  return cloneElement(node,{children:visit(content)});
 }
 return <>{visit(children)}</>;
}