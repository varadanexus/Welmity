import {registerHooks,syncBuiltinESMExports} from 'node:module';import path from 'node:path';import http from 'node:http';import https from 'node:https';import net from 'node:net';import tls from 'node:tls';
const blocked=()=>{throw Error('Network access blocked in offline AMITY regression suite');};
globalThis.fetch=blocked;http.request=blocked;http.get=blocked;https.request=blocked;https.get=blocked;net.connect=blocked;net.createConnection=blocked;net.Socket.prototype.connect=blocked;tls.connect=blocked;syncBuiltinESMExports();
registerHooks({resolve(specifier,context,nextResolve){if(specifier.startsWith('.')&&context.parentURL?.endsWith('.ts')&&!path.extname(specifier))return nextResolve(specifier+'.ts',context);return nextResolve(specifier,context);}});
