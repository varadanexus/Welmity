import {getWhatsAppOtpTemplateStatus} from '../src/lib/server/whatsapp-messaging.ts';
try{const status=await getWhatsAppOtpTemplateStatus();console.log('WhatsApp authentication template status:',status.toUpperCase());console.log('Read-only check. No messages sent.');}catch(e){console.error(e instanceof Error?e.message:'Template check failed.');process.exitCode=1;}
