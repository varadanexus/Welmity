export type DoctorField={key:string;label:string;kind?:'textarea'|'date'|'time'|'number'|'decimal'|'select'|'doctor'|'hospital';required?:boolean;max?:number;options?:string[]};
export const doctorModules=['doctors','doctor-credentials','doctor-affiliations','doctor-schedules','doctor-commercial'];
export const isDoctorModule=(m:string)=>doctorModules.includes(m);
export const doctorFields:Record<string,DoctorField[]>={
 "doctors": [
  {
   "key": "slug",
   "label": "Unique profile slug",
   "required": true,
   "max": 100
  },
  {
   "key": "name",
   "label": "Doctor display name",
   "required": true,
   "max": 150
  },
  {
   "key": "city",
   "label": "City in India",
   "required": true,
   "max": 100
  },
  {
   "key": "state",
   "label": "State / union territory",
   "max": 100
  },
  {
   "key": "designation",
   "label": "Professional designation",
   "max": 150
  },
  {
   "key": "qualifications",
   "label": "Verified qualifications (public summary)",
   "kind": "textarea",
   "max": 1000
  },
  {
   "key": "experience_years",
   "label": "Years of professional experience",
   "kind": "number"
  },
  {
   "key": "description",
   "label": "Public biography",
   "kind": "textarea",
   "required": true,
   "max": 2000
  },
  {
   "key": "specialty_slugs",
   "label": "Treatment guide slugs (comma separated)",
   "max": 2000
  },
  {
   "key": "clinical_expertise",
   "label": "Subspecialties and procedures",
   "kind": "textarea",
   "max": 2000
  },
  {
   "key": "languages",
   "label": "Languages",
   "max": 300
  },
  {
   "key": "website",
   "label": "Official HTTPS website",
   "max": 500
  },
  {
   "key": "onboarding",
   "label": "Onboarding stage",
   "kind": "select",
   "options": [
    "draft",
    "submitted",
    "under_review"
   ]
  }
 ],
 "doctor-credentials": [
  {
   "key": "doctor_slug",
   "label": "Doctor",
   "kind": "doctor",
   "required": true
  },
  {
   "key": "kind",
   "label": "Credential type",
   "kind": "select",
   "options": [
    "Medical registration",
    "Degree",
    "Fellowship",
    "Certification",
    "Other credential"
   ]
  },
  {
   "key": "issuer",
   "label": "Medical council / issuing authority",
   "required": true,
   "max": 150
  },
  {
   "key": "reference",
   "label": "Registration or certificate reference",
   "required": true,
   "max": 150
  },
  {
   "key": "evidence_ref",
   "label": "Private evidence reference (no upload)",
   "required": true,
   "max": 500
  },
  {
   "key": "valid_from",
   "label": "Valid from",
   "kind": "date"
  },
  {
   "key": "expires_on",
   "label": "Expiry date",
   "kind": "date"
  }
 ],
 "doctor-affiliations": [
  {
   "key": "doctor_slug",
   "label": "Doctor",
   "kind": "doctor",
   "required": true
  },
  {
   "key": "hospital_slug",
   "label": "Hospital / branch",
   "kind": "hospital",
   "required": true
  },
  {
   "key": "designation",
   "label": "Designation / department",
   "required": true,
   "max": 150
  },
  {
   "key": "starts_on",
   "label": "Start date",
   "kind": "date"
  },
  {
   "key": "expires_on",
   "label": "End date",
   "kind": "date"
  },
  {
   "key": "evidence_ref",
   "label": "Private affiliation evidence reference",
   "required": true,
   "max": 500
  }
 ],
 "doctor-schedules": [
  {
   "key": "doctor_slug",
   "label": "Doctor",
   "kind": "doctor",
   "required": true
  },
  {
   "key": "mode",
   "label": "Consultation mode",
   "kind": "select",
   "options": [
    "In person",
    "Online"
   ]
  },
  {
   "key": "day",
   "label": "Day of week",
   "kind": "select",
   "options": [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday"
   ]
  },
  {
   "key": "start_time",
   "label": "Start time (IST)",
   "kind": "time",
   "required": true
  },
  {
   "key": "end_time",
   "label": "End time (IST)",
   "kind": "time",
   "required": true
  },
  {
   "key": "duration_minutes",
   "label": "Slot length (minutes)",
   "kind": "number",
   "required": true
  },
  {
   "key": "status",
   "label": "Status",
   "kind": "select",
   "options": [
    "draft",
    "active",
    "archived"
   ]
  },
  {
   "key": "notes",
   "label": "Internal scheduling notes",
   "kind": "textarea",
   "max": 1000
  }
 ],
 "doctor-commercial": [
  {
   "key": "doctor_slug",
   "label": "Doctor",
   "kind": "doctor",
   "required": true
  },
  {
   "key": "title",
   "label": "Commercial record title",
   "required": true,
   "max": 150
  },
  {
   "key": "currency",
   "label": "Currency",
   "kind": "select",
   "options": [
    "INR",
    "USD",
    "EUR",
    "GBP",
    "AED",
    "OMR"
   ]
  },
  {
   "key": "consultation_fee",
   "label": "Consultation fee",
   "kind": "decimal"
  },
  {
   "key": "commission_percent",
   "label": "Commission (%)",
   "kind": "decimal"
  },
  {
   "key": "agreement_ref",
   "label": "Private agreement reference",
   "max": 500
  },
  {
   "key": "starts_on",
   "label": "Effective date",
   "kind": "date"
  },
  {
   "key": "expires_on",
   "label": "Expiry / renewal date",
   "kind": "date"
  },
  {
   "key": "payment_terms",
   "label": "Payment terms",
   "kind": "textarea",
   "max": 2000
  },
  {
   "key": "status",
   "label": "Status",
   "kind": "select",
   "options": [
    "draft",
    "active",
    "expired",
    "archived"
   ]
  }
 ]
};
