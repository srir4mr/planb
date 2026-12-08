import type { Locale } from "@/lib/garage/types";

/**
 * Privacy notice (DPDP Act 2023 + DPDP Rules 2025). Draft: have counsel review before launch.
 * Bump CONSENT_VERSION in lib/garage/data/actions.ts whenever the substance changes.
 */
export interface PrivacySection {
  heading: string;
  body: string[];
}

export const PRIVACY_UPDATED = "2026-12-08";
export const GRIEVANCE_EMAIL = "ride@planbclub.in";

const en: PrivacySection[] = [
  { heading: "Who we are", body: [`Plan B Garage is run by Plan B Superbike Club, Coimbatore, Tamil Nadu ("we"). We are the Data Fiduciary for the personal data described here. Contact: ${GRIEVANCE_EMAIL}.`] },
  {
    heading: "What we collect",
    body: [
      "Account: your Google account name, email address and a user ID.",
      "Garage data you enter: bikes (brand, model, year, nickname, optional registration number), odometer readings, maintenance intervals, service logs and costs, fuel logs, document types and expiry dates, and photos of bills or documents you choose to attach.",
      "Settings: language, average km per day, consent time, and push-notification subscription details if you turn reminders on.",
      "Billing (Pro only): subscription ID and status from Razorpay. We never see or store card or UPI details.",
      "We do not collect your location, contacts, or anything you have not entered.",
    ],
  },
  {
    heading: "Why we use it",
    body: [
      "Only to provide Plan B Garage: calculate when maintenance and documents are due, send the reminders you opt into, back up and sync your garage across your devices, show your history and costs, and manage your plan.",
      "\"Shop parts\" links open the Plan B Marketplace with your bike's brand and model filled in. Nothing else is shared with the marketplace.",
      "We do not sell your data, use it for advertising, or share it with insurers or garages.",
    ],
  },
  { heading: "Legal basis", body: ["Your consent, given on the consent screen before your data is first synced. You can withdraw it at any time by deleting your account (Settings → Delete account)."] },
  {
    heading: "Where it is stored and who processes it",
    body: [
      "Data is stored in India (Supabase, Mumbai region). Our processors are Supabase (database, sign-in, file storage), Vercel (app hosting), Google (sign-in), Razorpay (payments, Pro only), and your browser vendor's push service (reminder delivery).",
      "A copy of your garage is also kept on your device so the app works offline. Signing out or deleting your account erases it from that device.",
    ],
  },
  { heading: "How long we keep it", body: ["Until you delete your account. Deletion removes your account, bikes, logs and photos from our systems immediately; residual copies in our providers' encrypted backups expire within 30 days. Billing records we are legally required to keep are retained for the period the law requires."] },
  {
    heading: "Your rights",
    body: [
      "You can access and correct your data in the app at any time, delete it (Settings → Delete account), and withdraw consent the same way.",
      `For anything else, including a grievance, write to our grievance contact at ${GRIEVANCE_EMAIL}. We will respond within 30 days. If you are not satisfied, you may complain to the Data Protection Board of India.`,
      "You may nominate another person to exercise these rights on your behalf in case of death or incapacity by writing to us.",
    ],
  },
  { heading: "Age", body: ["Plan B Garage is for riders aged 18 and over. We do not knowingly process data of children."] },
  { heading: "Security", body: ["Data is encrypted in transit, access is restricted per account by row-level security, and photos are stored privately. If a breach affects you, we will inform you and the Data Protection Board as the law requires."] },
  { heading: "Changes", body: ["If this notice changes in a way that affects how we use your data, we will ask for your consent again in the app."] },
];

const ta: PrivacySection[] = [
  { heading: "நாங்கள் யார்", body: [`Plan B Garage-ஐ கோயம்புத்தூர், தமிழ்நாட்டைச் சேர்ந்த Plan B Superbike Club ("நாங்கள்") நடத்துகிறது. இங்கு விவரிக்கப்பட்ட தனிப்பட்ட தரவுக்கு நாங்களே தரவு பொறுப்பாளர் (Data Fiduciary). தொடர்புக்கு: ${GRIEVANCE_EMAIL}.`] },
  {
    heading: "நாங்கள் சேகரிப்பவை",
    body: [
      "கணக்கு: உங்கள் Google கணக்குப் பெயர், மின்னஞ்சல் முகவரி, பயனர் அடையாள எண்.",
      "நீங்கள் உள்ளிடும் கேரேஜ் தரவு: பைக்குகள் (பிராண்ட், மாடல், ஆண்டு, செல்லப் பெயர், விருப்பப் பதிவு எண்), ஓடோமீட்டர் அளவுகள், பராமரிப்பு இடைவெளிகள், சர்வீஸ் பதிவுகள் மற்றும் செலவுகள், எரிபொருள் பதிவுகள், ஆவண வகைகள் மற்றும் காலாவதி தேதிகள், நீங்கள் இணைக்கும் பில் அல்லது ஆவணப் புகைப்படங்கள்.",
      "அமைப்புகள்: மொழி, நாளொன்றுக்குச் சராசரி கி.மீ, ஒப்புதல் நேரம், நினைவூட்டல்களை இயக்கினால் புஷ் அறிவிப்பு விவரங்கள்.",
      "கட்டணம் (Pro மட்டும்): Razorpay-இலிருந்து சந்தா அடையாளம் மற்றும் நிலை. அட்டை அல்லது UPI விவரங்களை நாங்கள் பார்ப்பதோ சேமிப்பதோ இல்லை.",
      "உங்கள் இருப்பிடம், தொடர்புகள் அல்லது நீங்கள் உள்ளிடாத எதையும் நாங்கள் சேகரிப்பதில்லை.",
    ],
  },
  {
    heading: "ஏன் பயன்படுத்துகிறோம்",
    body: [
      "Plan B Garage சேவைக்காக மட்டும்: பராமரிப்பு மற்றும் ஆவணக் காலக்கெடுவைக் கணக்கிட, நீங்கள் ஒப்புக்கொண்ட நினைவூட்டல்களை அனுப்ப, உங்கள் கேரேஜைக் காப்புப் பிரதி எடுத்து சாதனங்களுக்கிடையே ஒத்திசைக்க, வரலாறு மற்றும் செலவுகளைக் காட்ட, உங்கள் திட்டத்தை நிர்வகிக்க.",
      "\"பாகங்கள் வாங்கு\" இணைப்புகள் உங்கள் பைக்கின் பிராண்ட் மற்றும் மாடலுடன் Plan B Marketplace-ஐத் திறக்கும். வேறு எதுவும் பகிரப்படாது.",
      "உங்கள் தரவை நாங்கள் விற்பதில்லை, விளம்பரத்திற்குப் பயன்படுத்துவதில்லை, காப்பீட்டு நிறுவனங்கள் அல்லது கேரேஜ்களுடன் பகிர்வதில்லை.",
    ],
  },
  { heading: "சட்ட அடிப்படை", body: ["உங்கள் தரவு முதன்முறை ஒத்திசைக்கப்படும் முன் ஒப்புதல் திரையில் நீங்கள் வழங்கும் ஒப்புதல். கணக்கை நீக்குவதன் மூலம் (அமைப்புகள் → கணக்கை நீக்கு) எப்போது வேண்டுமானாலும் திரும்பப் பெறலாம்."] },
  {
    heading: "எங்கு சேமிக்கப்படுகிறது, யார் செயலாக்குகிறார்கள்",
    body: [
      "தரவு இந்தியாவில் (Supabase, மும்பை) சேமிக்கப்படுகிறது. எங்கள் செயலாக்குநர்கள்: Supabase (தரவுத்தளம், உள்நுழைவு, கோப்புச் சேமிப்பு), Vercel (ஆப் ஹோஸ்டிங்), Google (உள்நுழைவு), Razorpay (கட்டணம், Pro மட்டும்), உங்கள் உலாவியின் புஷ் சேவை (நினைவூட்டல் விநியோகம்).",
      "ஆஃப்லைனில் வேலை செய்ய உங்கள் கேரேஜின் நகல் உங்கள் சாதனத்திலும் இருக்கும். வெளியேறினாலோ கணக்கை நீக்கினாலோ அது அந்தச் சாதனத்திலிருந்து அழிக்கப்படும்.",
    ],
  },
  { heading: "எவ்வளவு காலம் வைத்திருப்போம்", body: ["நீங்கள் கணக்கை நீக்கும் வரை. நீக்கும்போது உங்கள் கணக்கு, பைக்குகள், பதிவுகள், புகைப்படங்கள் உடனடியாக எங்கள் அமைப்புகளிலிருந்து அகற்றப்படும்; சேவை வழங்குநர்களின் மறைகுறியாக்கப்பட்ட காப்புப் பிரதிகளில் உள்ளவை 30 நாட்களுக்குள் காலாவதியாகும். சட்டப்படி வைத்திருக்க வேண்டிய கட்டணப் பதிவுகள் சட்டம் கூறும் காலம் வரை வைக்கப்படும்."] },
  {
    heading: "உங்கள் உரிமைகள்",
    body: [
      "ஆப்பில் எப்போது வேண்டுமானாலும் உங்கள் தரவைப் பார்க்கலாம், திருத்தலாம், நீக்கலாம் (அமைப்புகள் → கணக்கை நீக்கு), அதே வழியில் ஒப்புதலைத் திரும்பப் பெறலாம்.",
      `குறைதீர்ப்பு உட்பட வேறு எதற்கும் ${GRIEVANCE_EMAIL} என்ற முகவரிக்கு எழுதுங்கள். 30 நாட்களுக்குள் பதிலளிப்போம். திருப்தி இல்லையெனில் இந்திய தரவுப் பாதுகாப்பு வாரியத்திடம் புகார் அளிக்கலாம்.`,
      "மரணம் அல்லது இயலாமை ஏற்பட்டால் உங்கள் சார்பில் இந்த உரிமைகளைப் பயன்படுத்த வேறொருவரை நியமிக்க எங்களுக்கு எழுதலாம்.",
    ],
  },
  { heading: "வயது", body: ["Plan B Garage 18 வயது மற்றும் அதற்கு மேற்பட்ட ரைடர்களுக்கானது. குழந்தைகளின் தரவை நாங்கள் தெரிந்தே செயலாக்குவதில்லை."] },
  { heading: "பாதுகாப்பு", body: ["தரவு பரிமாற்றத்தின்போது மறைகுறியாக்கப்படுகிறது, ஒவ்வொரு கணக்கிற்கும் அணுகல் கட்டுப்படுத்தப்படுகிறது, புகைப்படங்கள் தனிப்பட்ட முறையில் சேமிக்கப்படுகின்றன. தரவு மீறல் உங்களைப் பாதித்தால், சட்டப்படி உங்களுக்கும் தரவுப் பாதுகாப்பு வாரியத்திற்கும் தெரிவிப்போம்."] },
  { heading: "மாற்றங்கள்", body: ["உங்கள் தரவைப் பயன்படுத்தும் முறையைப் பாதிக்கும் வகையில் இந்த அறிவிப்பு மாறினால், ஆப்பில் மீண்டும் உங்கள் ஒப்புதலைக் கேட்போம்."] },
];

export const PRIVACY: Record<Locale, PrivacySection[]> = { en, ta };
