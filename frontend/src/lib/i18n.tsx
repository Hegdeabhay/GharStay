import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { store } from "./api";

export const LANGUAGES = { en: "English", hi: "हिन्दी", ta: "தமிழ்", te: "తెలుగు", kn: "ಕನ್ನಡ", bn: "বাংলা", mr: "मराठी" } as const;
export type Lang = keyof typeof LANGUAGES;
const en = {
  "where": "Where in India?",
  "city": "City or place",
  "checkIn": "Check-in",
  "checkOut": "Check-out",
  "guests": "Guests",
  "search": "Search",
  "login": "Log in",
  "logout": "Log out",
  "becomeHost": "Become a Host",
  "hostDashboard": "Host Dashboard",
  "myTrips": "My Trips",
  "experiences": "Experiences",
  "admin": "Admin",
  "heroTitle": "Poora India, Apna Ghar",
  "heroSub": "Stay like a local anywhere in India",
  "madeFor": "Made for Bharat",
  "byState": "Explore by State",
  "trending": "Trending This Week",
  "allStays": "Stays across India",
  "list": "List",
  "map": "Map",
  "perNight": "night",
  "veg": "Veg",
  "nonVeg": "Non-Veg",
  "bothFood": "Veg & Non-Veg",
  "jain": "Jain",
  "verified": "Verified",
  "aadhaar": "Aadhaar Verified",
  "filters": "Filters",
  "state": "State",
  "allStates": "All states",
  "price": "Price per night",
  "food": "Food",
  "amenities": "Amenities",
  "propertyType": "Property type",
  "category": "Category",
  "clear": "Clear all",
  "noResults": "No stays match these filters.",
  "approx": "Approximate location. Exact address is shared after booking.",
  "bookNow": "Book Now",
  "guestFee": "Guest fee (5%)",
  "total": "Total",
  "rules": "House rules",
  "nearby": "Nearby",
  "reviews": "Reviews",
  "checkout": "Confirm and pay",
  "upcoming": "Upcoming",
  "past": "Past",
  "cancelled": "Cancelled",
  "wishlist": "Wishlist"
};
export type Key = keyof typeof en;
const strings: Record<Lang, Record<Key, string>> = {
  en,
  hi: {"where": "भारत में कहाँ?", "city": "शहर या जगह", "checkIn": "चेक-इन", "checkOut": "चेक-आउट", "guests": "मेहमान", "search": "खोजें", "login": "लॉग इन", "logout": "लॉग आउट", "becomeHost": "होस्ट बनें", "hostDashboard": "होस्ट डैशबोर्ड", "myTrips": "मेरी यात्राएँ", "experiences": "अनुभव", "admin": "एडमिन", "heroTitle": "पूरा इंडिया, अपना घर", "heroSub": "भारत में कहीं भी स्थानीय की तरह रहें", "madeFor": "भारत के लिए निर्मित", "byState": "राज्य के अनुसार देखें", "trending": "इस हफ्ते लोकप्रिय", "allStays": "भारत भर में ठहरने की जगहें", "list": "सूची", "map": "नक्शा", "perNight": "रात", "veg": "शाकाहारी", "nonVeg": "मांसाहारी", "bothFood": "शाकाहारी व मांसाहारी", "jain": "जैन", "verified": "सत्यापित", "aadhaar": "आधार सत्यापित", "filters": "फ़िल्टर", "state": "राज्य", "allStates": "सभी राज्य", "price": "प्रति रात कीमत", "food": "भोजन", "amenities": "सुविधाएँ", "propertyType": "संपत्ति का प्रकार", "category": "श्रेणी", "clear": "सब हटाएँ", "noResults": "इन फ़िल्टर से कोई जगह नहीं मिली।", "approx": "अनुमानित स्थान। सही पता बुकिंग के बाद मिलेगा।", "bookNow": "अभी बुक करें", "guestFee": "मेहमान शुल्क (5%)", "total": "कुल", "rules": "घर के नियम", "nearby": "आस-पास", "reviews": "समीक्षाएँ", "checkout": "पुष्टि करें और भुगतान करें", "upcoming": "आगामी", "past": "पिछली", "cancelled": "रद्द", "wishlist": "पसंदीदा"},
  ta: {"where": "இந்தியாவில் எங்கே?", "city": "நகரம் அல்லது இடம்", "checkIn": "செக்-இன்", "checkOut": "செக்-அவுட்", "guests": "விருந்தினர்கள்", "search": "தேடு", "login": "உள்நுழை", "logout": "வெளியேறு", "becomeHost": "ஹோஸ்ட் ஆகுங்கள்", "hostDashboard": "ஹோஸ்ட் பலகை", "myTrips": "என் பயணங்கள்", "experiences": "அனுபவங்கள்", "admin": "நிர்வாகி", "heroTitle": "முழு இந்தியா, நம் வீடு", "heroSub": "இந்தியாவில் எங்கும் உள்ளூர்வாசி போல் தங்குங்கள்", "madeFor": "பாரதத்திற்காக உருவாக்கப்பட்டது", "byState": "மாநிலம் வாரியாக", "trending": "இந்த வாரம் பிரபலம்", "allStays": "இந்தியா முழுவதும் தங்குமிடங்கள்", "list": "பட்டியல்", "map": "வரைபடம்", "perNight": "இரவு", "veg": "சைவம்", "nonVeg": "அசைவம்", "bothFood": "சைவம் & அசைவம்", "jain": "ஜெயின்", "verified": "சரிபார்க்கப்பட்டது", "aadhaar": "ஆதார் சரிபார்க்கப்பட்டது", "filters": "வடிகட்டிகள்", "state": "மாநிலம்", "allStates": "அனைத்து மாநிலங்கள்", "price": "ஓர் இரவு விலை", "food": "உணவு", "amenities": "வசதிகள்", "propertyType": "சொத்து வகை", "category": "வகை", "clear": "அனைத்தையும் அழி", "noResults": "இந்த வடிகட்டிகளுக்கு தங்குமிடம் இல்லை.", "approx": "தோராயமான இடம். சரியான முகவரி முன்பதிவுக்குப் பின்.", "bookNow": "இப்போது பதிவு செய்", "guestFee": "விருந்தினர் கட்டணம் (5%)", "total": "மொத்தம்", "rules": "வீட்டு விதிகள்", "nearby": "அருகில்", "reviews": "மதிப்புரைகள்", "checkout": "உறுதிசெய்து செலுத்து", "upcoming": "வரவிருப்பவை", "past": "முந்தையவை", "cancelled": "ரத்து", "wishlist": "விருப்பப்பட்டியல்"},
  te: {"where": "భారతదేశంలో ఎక్కడ?", "city": "నగరం లేదా ప్రదేశం", "checkIn": "చెక్-ఇన్", "checkOut": "చెక్-అవుట్", "guests": "అతిథులు", "search": "వెతకండి", "login": "లాగిన్", "logout": "లాగ్ అవుట్", "becomeHost": "హోస్ట్ అవ్వండి", "hostDashboard": "హోస్ట్ డాష్‌బోర్డ్", "myTrips": "నా ప్రయాణాలు", "experiences": "అనుభవాలు", "admin": "అడ్మిన్", "heroTitle": "దేశమంతా, మన ఇల్లు", "heroSub": "భారతదేశంలో ఎక్కడైనా స్థానికుల్లా ఉండండి", "madeFor": "భారత్ కోసం రూపొందింది", "byState": "రాష్ట్రాల వారీగా", "trending": "ఈ వారం ట్రెండింగ్", "allStays": "భారతదేశమంతటా బసలు", "list": "జాబితా", "map": "మ్యాప్", "perNight": "రాత్రి", "veg": "శాకాహారం", "nonVeg": "మాంసాహారం", "bothFood": "శాక & మాంసాహారం", "jain": "జైన్", "verified": "ధృవీకరించబడింది", "aadhaar": "ఆధార్ ధృవీకరణ", "filters": "ఫిల్టర్లు", "state": "రాష్ట్రం", "allStates": "అన్ని రాష్ట్రాలు", "price": "ఒక రాత్రి ధర", "food": "ఆహారం", "amenities": "సౌకర్యాలు", "propertyType": "ఆస్తి రకం", "category": "వర్గం", "clear": "అన్నీ తొలగించు", "noResults": "ఈ ఫిల్టర్లకు బసలు లేవు.", "approx": "సుమారు స్థానం. ఖచ్చిత చిరునామా బుకింగ్ తర్వాత.", "bookNow": "ఇప్పుడే బుక్ చేయండి", "guestFee": "అతిథి రుసుము (5%)", "total": "మొత్తం", "rules": "ఇంటి నియమాలు", "nearby": "సమీపంలో", "reviews": "సమీక్షలు", "checkout": "నిర్ధారించి చెల్లించండి", "upcoming": "రాబోయేవి", "past": "గతం", "cancelled": "రద్దు", "wishlist": "విష్‌లిస్ట్"},
  kn: {"where": "ಭಾರತದಲ್ಲಿ ಎಲ್ಲಿ?", "city": "ನಗರ ಅಥವಾ ಸ್ಥಳ", "checkIn": "ಚೆಕ್-ಇನ್", "checkOut": "ಚೆಕ್-ಔಟ್", "guests": "ಅತಿಥಿಗಳು", "search": "ಹುಡುಕಿ", "login": "ಲಾಗಿನ್", "logout": "ಲಾಗ್ ಔಟ್", "becomeHost": "ಆತಿಥೇಯರಾಗಿ", "hostDashboard": "ಆತಿಥೇಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್", "myTrips": "ನನ್ನ ಪ್ರವಾಸಗಳು", "experiences": "ಅನುಭವಗಳು", "admin": "ನಿರ್ವಾಹಕ", "heroTitle": "ಇಡೀ ಭಾರತ, ನಮ್ಮ ಮನೆ", "heroSub": "ಭಾರತದಲ್ಲಿ ಎಲ್ಲಿಯಾದರೂ ಸ್ಥಳೀಯರಂತೆ ತಂಗಿ", "madeFor": "ಭಾರತಕ್ಕಾಗಿ ನಿರ್ಮಿತ", "byState": "ರಾಜ್ಯವಾರು ಅನ್ವೇಷಿಸಿ", "trending": "ಈ ವಾರದ ಟ್ರೆಂಡಿಂಗ್", "allStays": "ಭಾರತದಾದ್ಯಂತ ವಾಸ್ತವ್ಯಗಳು", "list": "ಪಟ್ಟಿ", "map": "ನಕ್ಷೆ", "perNight": "ರಾತ್ರಿ", "veg": "ಸಸ್ಯಾಹಾರ", "nonVeg": "ಮಾಂಸಾಹಾರ", "bothFood": "ಸಸ್ಯ ಮತ್ತು ಮಾಂಸಾಹಾರ", "jain": "ಜೈನ", "verified": "ಪರಿಶೀಲಿಸಲಾಗಿದೆ", "aadhaar": "ಆಧಾರ್ ಪರಿಶೀಲಿತ", "filters": "ಫಿಲ್ಟರ್‌ಗಳು", "state": "ರಾಜ್ಯ", "allStates": "ಎಲ್ಲಾ ರಾಜ್ಯಗಳು", "price": "ಪ್ರತಿ ರಾತ್ರಿ ಬೆಲೆ", "food": "ಆಹಾರ", "amenities": "ಸೌಲಭ್ಯಗಳು", "propertyType": "ಆಸ್ತಿ ಪ್ರಕಾರ", "category": "ವರ್ಗ", "clear": "ಎಲ್ಲ ತೆರವುಗೊಳಿಸಿ", "noResults": "ಈ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ವಾಸ್ತವ್ಯಗಳಿಲ್ಲ.", "approx": "ಅಂದಾಜು ಸ್ಥಳ. ನಿಖರ ವಿಳಾಸ ಬುಕಿಂಗ್ ನಂತರ.", "bookNow": "ಈಗ ಬುಕ್ ಮಾಡಿ", "guestFee": "ಅತಿಥಿ ಶುಲ್ಕ (5%)", "total": "ಒಟ್ಟು", "rules": "ಮನೆಯ ನಿಯಮಗಳು", "nearby": "ಹತ್ತಿರದಲ್ಲಿ", "reviews": "ವಿಮರ್ಶೆಗಳು", "checkout": "ದೃಢೀಕರಿಸಿ ಪಾವತಿಸಿ", "upcoming": "ಮುಂಬರುವ", "past": "ಹಿಂದಿನ", "cancelled": "ರದ್ದಾದ", "wishlist": "ಇಚ್ಛೆಪಟ್ಟಿ"},
  bn: {"where": "ভারতে কোথায়?", "city": "শহর বা জায়গা", "checkIn": "চেক-ইন", "checkOut": "চেক-আউট", "guests": "অতিথি", "search": "খুঁজুন", "login": "লগ ইন", "logout": "লগ আউট", "becomeHost": "হোস্ট হোন", "hostDashboard": "হোস্ট ড্যাশবোর্ড", "myTrips": "আমার ভ্রমণ", "experiences": "অভিজ্ঞতা", "admin": "অ্যাডমিন", "heroTitle": "সারা ভারত, আপন ঘর", "heroSub": "ভারতের যেকোনো জায়গায় স্থানীয়দের মতো থাকুন", "madeFor": "ভারতের জন্য তৈরি", "byState": "রাজ্য অনুযায়ী দেখুন", "trending": "এই সপ্তাহে জনপ্রিয়", "allStays": "সারা ভারতে থাকার জায়গা", "list": "তালিকা", "map": "মানচিত্র", "perNight": "রাত", "veg": "নিরামিষ", "nonVeg": "আমিষ", "bothFood": "নিরামিষ ও আমিষ", "jain": "জৈন", "verified": "যাচাইকৃত", "aadhaar": "আধার যাচাইকৃত", "filters": "ফিল্টার", "state": "রাজ্য", "allStates": "সব রাজ্য", "price": "প্রতি রাতের দাম", "food": "খাবার", "amenities": "সুবিধা", "propertyType": "সম্পত্তির ধরন", "category": "বিভাগ", "clear": "সব মুছুন", "noResults": "এই ফিল্টারে কোনো জায়গা নেই।", "approx": "আনুমানিক অবস্থান। সঠিক ঠিকানা বুকিংয়ের পরে।", "bookNow": "এখনই বুক করুন", "guestFee": "অতিথি ফি (5%)", "total": "মোট", "rules": "বাড়ির নিয়ম", "nearby": "কাছাকাছি", "reviews": "রিভিউ", "checkout": "নিশ্চিত করে টাকা দিন", "upcoming": "আসন্ন", "past": "আগের", "cancelled": "বাতিল", "wishlist": "পছন্দের তালিকা"},
  mr: {"where": "भारतात कुठे?", "city": "शहर किंवा ठिकाण", "checkIn": "चेक-इन", "checkOut": "चेक-आउट", "guests": "पाहुणे", "search": "शोधा", "login": "लॉग इन", "logout": "लॉग आउट", "becomeHost": "होस्ट बना", "hostDashboard": "होस्ट डॅशबोर्ड", "myTrips": "माझ्या सहली", "experiences": "अनुभव", "admin": "अ‍ॅडमिन", "heroTitle": "संपूर्ण भारत, आपलं घर", "heroSub": "भारतात कुठेही स्थानिकांसारखे राहा", "madeFor": "भारतासाठी बनवलेले", "byState": "राज्यानुसार पाहा", "trending": "या आठवड्यात लोकप्रिय", "allStays": "भारतभरातील मुक्काम", "list": "यादी", "map": "नकाशा", "perNight": "रात्र", "veg": "शाकाहारी", "nonVeg": "मांसाहारी", "bothFood": "शाकाहारी व मांसाहारी", "jain": "जैन", "verified": "सत्यापित", "aadhaar": "आधार सत्यापित", "filters": "फिल्टर", "state": "राज्य", "allStates": "सर्व राज्ये", "price": "प्रति रात्र दर", "food": "जेवण", "amenities": "सुविधा", "propertyType": "मालमत्तेचा प्रकार", "category": "श्रेणी", "clear": "सर्व काढा", "noResults": "या फिल्टरसाठी मुक्काम नाही.", "approx": "अंदाजे ठिकाण. अचूक पत्ता बुकिंगनंतर.", "bookNow": "आत्ता बुक करा", "guestFee": "पाहुणे शुल्क (5%)", "total": "एकूण", "rules": "घराचे नियम", "nearby": "जवळपास", "reviews": "अभिप्राय", "checkout": "निश्चित करा व पैसे भरा", "upcoming": "आगामी", "past": "मागील", "cancelled": "रद्द", "wishlist": "आवडती यादी"},
};

const Context = createContext({ lang: "en" as Lang, setLang: (_: Lang) => {}, t: (k: Key): string => en[k] });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = store("gharstay_lang") as Lang | null;
    return saved && saved in LANGUAGES ? saved : "en";
  });
  useEffect(() => {
    store("gharstay_lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);
  return <Context.Provider value={{ lang, setLang, t: (k) => strings[lang][k] }}>{children}</Context.Provider>;
}

export const useI18n = () => useContext(Context);
