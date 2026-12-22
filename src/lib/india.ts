export const checked='2026-12-21';
// Title, official URL, applicable period and interpretation. Recheck before publication.
export const sources={
 bill:['Singapore Ministry of Health · SB810K','https://www.moh.gov.sg/managing-expenses/bills-and-fee-benchmarks/cost-financing/tosp-sb810k-bill-information/','2023','Single-knee primary total replacement. Singapore citizens, private hospital inpatient bills in SGD, middle 50%, including implants, other hospital charges and GST before insurance or MediSave. Not visitor prices.'],
 waits:['AIHW · Elective surgery admissions','https://www.aihw.gov.au/news-media/media-releases/2025/2025-december/elective-surgery-admissions-continue-to-rise-while-wait-times-stabilise','2023–24 and 2024–25','Australian public elective cataract list to admission, median days for admitted patients. Not referral to consultation.'],
 travel:['Ministry of Tourism · Promotion of Medical Value Travel','https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2352269&lang=1&reg=3','21 December 2026','Ministry roles and facilitation, not an endorsement.'],
 portal:['SEPC · Heal in India','https://www.indiahealthcaretourism.com/','December 2026','Check listings directly with the facility.'],
 visa:['Government of India · e-Visa','https://indianvisaonline.gov.in/evisa/','December 2026','Recheck medical and attendant conditions for each passport.'],
 benefit:['Ministry of Health · PM-JAY coverage','https://www.pib.gov.in/PressReleasePage.aspx?PRID=2346163&lang=2&reg=48','6 December 2026','Eligibility required. Not a quotation or visitor benefit.'],
 digital:['Ayushman Bharat Digital Mission','https://abdm.gov.in/','December 2026','Digital infrastructure, not insurance.'],
 infrastructure:['Ministry of Health · PM-ABHIM','https://www.pib.gov.in/PressReleasePage.aspx?PRID=2239631&lang=2&reg=48','13 March 2026','Infrastructure investment does not establish local availability.'],
} as const;
export const fields=[['Cardiac care','cardiology'],['Oncology','medical-oncology'],['Orthopaedics','orthopaedics-joint-replacement'],['Neurosciences','neurology'],['Gastroenterology','gastroenterology'],['Ophthalmology','ophthalmology'],['Fertility care','fertility-ivf-reproductive-medicine'],['Dental care','dentistry'],['Minimally invasive surgery','general-laparoscopic-surgery'],['Robotic surgery','robotic-surgery'],['Rehabilitation','physical-medicine-rehabilitation'],['Preventive healthcare','preventive-health-check-ups']];
export const indiaQuestions=[
 ['Why consider India for medical treatment?','You may find several disciplines at one hospital. Weigh the team’s experience and the total cost of travelling against options at home.','Explore care','#care'],
 ['How are hospitals evaluated?','Check the exact campus, the scope of accreditation, critical care support and who takes responsibility after discharge.','Check quality','#quality'],
 ['How can I verify a doctor’s credentials?','Request the registration number and issuing council. Match the name and qualifications against the relevant register and resolve gaps with the council.','Verification guide','/knowledge/verify-provider-credentials'],
 ['How much might treatment cost?','Implants, length of stay and unexpected tests can change a bill. Compare the same procedure and room category.','Compare quotations','#costs'],
 ['How soon can I obtain an appointment?','The treating team may need to review your case first. Ask which dates are provisional and which are confirmed.','Understand scheduling','#access'],
 ['How do I request a treatment estimate?','Start with your speciality and preferred city. Ask for a dated written breakdown and its expiry date. Do not send reports through this site.','Request an estimate','/cost-planner'],
 ['Do I need a medical visa?','Check with your Indian mission before booking. The route depends on your passport and purpose of travel.','Review visa guidance','#heal'],
 ['Can a family member accompany me?','Check separate entry permission and hospital overnight policies. Plan a nearby room if the ward cannot host a companion.','Prepare for travel','/knowledge/questions-before-medical-travel'],
 ['Can I consult a specialist before travelling?','Ask whether a remote review is permitted from your country and what still requires an in-person assessment.','Prepare for review','/second-opinion'],
 ['How is follow-up coordinated?','Before leaving, request a discharge summary and a handover plan for your local clinician, with contact details for questions.','Plan continuity','/knowledge/continuity-of-care'],
 ['Are government healthcare schemes available to foreign visitors?','A medical visa does not establish eligibility. Confirm financing separately with the hospital and insurer.','Understand programmes','#programmes'],
 ['Can WELMITY help with travel planning?','Our coordinators can discuss airport transfers, accessible rooms, interpreters and companion needs.','Plan my stay','/travel-support']];
