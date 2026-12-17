export const communicationWorkspaces = [
 {id:'email',title:'Email',icon:'EM',description:'Corporate inbox, correspondence and delivery history.',planned:'Zoho inbox synchronization, compose, drafts, sent mail and approved templates.',metrics:[['Email callback preferences','emailOpen']]},
 {id:'whatsapp',title:'WhatsApp',icon:'WA',description:'Patient and partner messaging operations.',planned:'Conversations, approved templates, message history and controlled delivery.',metrics:[['WhatsApp callback preferences','whatsappOpen']]},
 {id:'call-management',title:'Call Management',icon:'CM',description:'Callback queue, scheduled calls and call history.',planned:'Manual call logs, scheduling, missed calls and callback assignment.',metrics:[['Open phone callback requests','phoneOpen'],['New phone callback requests','phoneNew']]},
 {id:'contact-directory',title:'Contact Directory',icon:'CD',description:'Shared patient, partner and internal contact directory.',planned:'Deduplicated contacts, consent, access scopes and links to existing masters.',metrics:[['Active AMITY enquiries','total'],['Open AMITY enquiries','open']]},
 {id:'meetings',title:'Meetings',icon:'MT',description:'Meeting scheduling, calendar and waiting room.',planned:'Meeting scheduling, participants, waiting room and meeting history.',metrics:[]},
 {id:'notification-studio',title:'Notification Studio',icon:'NS',description:'Templates, scheduled notifications and delivery analytics.',planned:'Approved templates, delivery controls, scheduling and notification analytics.',metrics:[]},
 {id:'follow-up-centre',title:'Follow-up Centre',icon:'FU',description:'Follow-up tasks, due dates and coordination.',planned:'Assignments, tasks, reminders and completion history.',metrics:[['Overdue AMITY follow-ups','overdue'],['Due today','dueToday'],['Upcoming follow-ups','upcoming'],['Open AMITY enquiries','open']]},
] as const;
export const isCommunicationWorkspace=(id:string)=>communicationWorkspaces.some(w=>w.id===id);
export type CommunicationCounts=Record<'total'|'open'|'emailOpen'|'whatsappOpen'|'phoneOpen'|'phoneNew'|'overdue'|'dueToday'|'upcoming',number>;
