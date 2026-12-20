export const OUTBOUND_MAX=4*1024*1024;
export const STICKER_MAX=99999;
export const OUTBOUND_MIME=['application/pdf','image/jpeg','image/png','image/webp','audio/ogg','audio/mpeg','video/mp4'] as const;
export type OutboundMime=typeof OUTBOUND_MIME[number];
export const outboundMime=(value:unknown):value is OutboundMime=>OUTBOUND_MIME.some(m=>m===value);
export const canCaption=(mime:string)=>mime==='image/jpeg'||mime==='image/png';
export const outboundLimit=(mime:string)=>mime==='image/webp'?STICKER_MAX:OUTBOUND_MAX;
export const OUTBOUND_UPLOAD='/api/welmity-whatsapp-live?view=outbound_upload';
export const OUTBOUND_MEDIA_PATH='/api/welmity-whatsapp-media';