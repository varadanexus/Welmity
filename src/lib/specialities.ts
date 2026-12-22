// Department | areas of interest and search synonyms. Procedures are nested, not provider claims.
export const departments=['Medicine','Surgery','Women & children','Transplant & advanced care','Diagnostics & support','Dental care','Rehabilitation & wellness'];
const index=`General & Internal Medicine|general physician, primary care
Cardiology|heart, cardiac care, ECG, angiography
Neurology|brain, nerves, epilepsy, neurosciences
Gastroenterology|digestive health, endoscopy, colonoscopy
Hepatology|liver, hepatitis
Nephrology|kidney, renal care, dialysis
Pulmonology|lung, respiratory medicine, asthma
Endocrinology & Diabetology|diabetes, thyroid, hormones
Rheumatology|arthritis, autoimmune conditions
Medical Oncology|cancer care, chemotherapy
Haematology|blood disorders, anaemia
Dermatology|skin, aesthetics, acne
Psychiatry|mental health, mood disorders
Infectious Diseases|infections, tropical medicine
Geriatric Medicine|older adults, ageing
Clinical Immunology & Allergy|immune system, allergy testing
Sleep Medicine|sleep apnoea, sleep studies
Pain Management|chronic pain, pain clinic
Clinical Pharmacology|medicine review, drug interactions
Community Medicine|public health, prevention

General & Laparoscopic Surgery|keyhole surgery, hernia, gallbladder
Cardiothoracic Surgery|heart bypass, CABG, valve surgery
Vascular Surgery|blood vessels, varicose veins
Neurosurgery|brain surgery, neurosciences
Orthopaedics & Joint Replacement|bone, hip replacement, knee replacement
Spine Surgery|back, disc surgery, spinal fusion
Sports Injury Surgery|ACL, arthroscopy, ligament repair
Surgical Oncology|cancer surgery, tumour removal
Surgical Gastroenterology|digestive surgery, stomach surgery
Hepatobiliary & Pancreatic Surgery|liver surgery, bile duct, pancreas
Urology & Andrology|urinary tract, kidney stones, prostate
Plastic & Reconstructive Surgery|reconstruction, scar revision
Cosmetic Surgery|aesthetics, rhinoplasty
Bariatric & Metabolic Surgery|weight loss, gastric sleeve, gastric bypass
ENT & Head and Neck Surgery|ear nose throat, sinus, hearing
Ophthalmology|eye care, cataract, LASIK, retina
Colorectal Surgery|bowel, colon, rectal surgery
Robotic Surgery|robot assisted procedures
Oral & Maxillofacial Surgery|jaw surgery, facial surgery
Breast Surgery|breast reconstruction, lumpectomy
Endocrine Surgery|thyroid surgery, adrenal surgery
Hand & Microsurgery|wrist, tendon repair
Burns & Reconstructive Care|burn scars, skin grafts

Obstetrics & Gynaecology|women’s health, pregnancy, OBGYN
Fertility, IVF & Reproductive Medicine|infertility, assisted reproduction
Maternal & Foetal Medicine|prenatal assessment, high risk pregnancy
Gynaecological Oncology|cervical cancer, ovarian cancer
Urogynaecology|pelvic floor, bladder
Paediatrics|children, child health
Neonatology|newborn care, NICU
Paediatric Surgery|children’s surgery
Paediatric Cardiology|children’s heart care
Paediatric Neurology|children’s brain and nerve care
Paediatric Oncology|childhood cancer
Paediatric Nephrology|children’s kidney care
Paediatric Gastroenterology|children’s digestive health
Paediatric Orthopaedics|children’s bones and joints
Paediatric Endocrinology|childhood diabetes, growth

Kidney Transplant|renal transplant
Liver Transplant|hepatic transplant
Heart Transplant|cardiac transplant
Lung Transplant|pulmonary transplant
Bone Marrow Transplant|stem cell transplant, BMT
Radiation Oncology|radiotherapy, cancer care
Nuclear Medicine|PET scan, isotope imaging
Interventional Radiology|image guided procedures
Interventional Cardiology|angioplasty, heart stent
Medical Genetics|genetic counselling, genetic testing
Critical Care Medicine|intensive care, ICU
Palliative Care|symptom support, comfort care

Radiology & Medical Imaging|MRI, CT scan, ultrasound, X-ray
Pathology|biopsy review, histology
Laboratory Medicine|blood tests, lab testing
Anaesthesiology|anaesthesia, perioperative care
Emergency Medicine|urgent care, emergency department
Transfusion Medicine|blood bank, blood transfusion
Clinical Nutrition|nutrition support
Microbiology|culture tests, infection testing
Preventive Health Screening|screening tests, early detection

Dentistry|dental care, tooth, fillings
Dental Implants|tooth replacement
Orthodontics|braces, aligners
Periodontics|gum care
Endodontics|root canal
Prosthodontics|crowns, bridges, dentures
Paediatric Dentistry|children’s dental care
Cosmetic Dentistry|veneers, whitening

Physiotherapy|physical therapy, mobility
Occupational Therapy|daily living skills
Speech & Swallowing Therapy|speech therapy, dysphagia
Physical Medicine & Rehabilitation|rehab, physiatry
Sports Medicine|sports injuries, return to sport
Nutrition & Dietetics|dietitian, dietary planning
Preventive Health Check-ups|health checks, checkups
Ayurveda|traditional wellness
Yoga & Wellness|movement, relaxation
Hair Restoration|hair loss, hair transplant`;
export const specialities=index.split('\n\n').flatMap((rows,i)=>rows.split('\n').map(row=>{
 const [name,areas]=row.split('|');
 const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
 return {name,slug,areas,department:departments[i],restricted:i===3&&name.endsWith('Transplant')||name.startsWith('Fertility'),urgent:name==='Emergency Medicine'||name==='Critical Care Medicine'};
}));
export const choices=[...specialities.filter(x=>!x.urgent).map(x=>x.name).sort(),'Other speciality','Not sure yet'];
export const normal=(s:string)=>s.toLowerCase().replaceAll('ae','e').replaceAll('oe','e').replaceAll('our','or').replace(/[^a-z0-9]/g,'');
export const emergency='For an emergency, contact local emergency services immediately. Do not wait for a website response.';
export const eligibility='Subject to eligibility, verification and approvals. No donor matching or organ procurement.';
