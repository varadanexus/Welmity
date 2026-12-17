import assert from 'node:assert/strict';import fs from 'node:fs';import {validateFormMetric,conversionTotals} from '../src/lib/amity-conversion.ts';
const requestId='d4f38e28-7c8e-4652-b49a-18d1636a5d85';
for(const source of ['sandbox','preview'])for(const event of ['open','step_two','cancel'])assert.deepEqual(validateFormMetric({requestId,source,event}),{requestId,source,event});
for(const bad of [null,[],{}, {requestId:'bad',source:'sandbox',event:'open'}, {requestId,source:'public',event:'open'}, {requestId,source:'sandbox',event:'submit'}, {requestId,source:'sandbox',event:'open',contact:'x'}])assert.equal(validateFormMetric(bad),null);
const rows=[{day:'2026-12-17',source:'sandbox',opened:4,step_two:3,submitted:2,cancelled:1,pending:1,qualified:1},{day:'2026-12-18',source:'sandbox',opened:1,step_two:1,submitted:1,cancelled:0,pending:0,qualified:0},{day:'2026-12-18',source:'preview',opened:1,step_two:0,submitted:0,cancelled:0,pending:1,qualified:0}];
assert.deepEqual(conversionTotals(rows,'sandbox'),{opened:5,step_two:4,submitted:3,cancelled:1,pending:1,qualified:1,completion:60});assert.equal(conversionTotals(rows,'preview').completion,0);assert.equal(conversionTotals([],'preview').completion,null);

console.log('PASS: conversion cohort math functional checks.');
