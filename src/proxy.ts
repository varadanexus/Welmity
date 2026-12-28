import {NextResponse,type NextRequest} from 'next/server';
import {localeOf} from './lib/locales';
import {releasedLocales} from './lib/server/search-config.mjs';

// Overwrite any caller-supplied value. Never use this header for authorization or indexing.
export function proxy(request:NextRequest){
 const headers=new Headers(request.headers);
 const lang=localeOf(request.nextUrl.pathname.split('/')[1]);
 headers.set('x-welmity-language',releasedLocales.includes(lang)?lang:'en');
 return NextResponse.next({request:{headers}});
}
// Match locale documents only. Keep this static literal aligned with locales.ts.
export const config={matcher:['/:lang(ar|fr|bn|ru|es|pt|sw|hi|ur)/:parts*']};