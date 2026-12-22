import React from "react";
const words: Record<string, string> = {
  "All Sarees": "அனைத்து சேலைகள்",
  "Silk Sarees": "பட்டுச் சேலைகள்",
  "Pure Silk Sarees": "தூய பட்டுச் சேலைகள்",
  "Bridal & Wedding": "திருமணம்",
  "Bridal & Wedding Collection": "திருமணச் சேலைகள்",
  "Handloom Cotton": "கைத்தறிப் பருத்தி",
  "Handloom Cotton Sarees": "கைத்தறிப் பருத்திச் சேலைகள்",
  "Festive Edit": "விழாக்காலம்",
  "Our Story": "எங்கள் கதை",
  "My Orders": "என் ஆர்டர்கள்",
  "Account Settings": "கணக்கு அமைப்புகள்",
  "Sign Out": "வெளியேறு",
  "Sign In": "உள்நுழைக",
  "Create Account": "கணக்கை உருவாக்கு",
  Search: "தேடுக",
  Register: "பதிவு செய்க",
  "Shop Saree Collection": "சேலைகளைப் பார்க்க",
  "Explore Sarees": "சேலைகளைப் பார்க்க",
  "Order Summary": "ஆர்டர் சுருக்கம்",
  "Order Request & Delivery Details": "ஆர்டர் மற்றும் விநியோக விவரங்கள்",
  "Customer & Delivery Address": "பெறுநர் முகவரி",
  "Full Name *": "முழுப் பெயர் *",
  "Mobile Number (10 digits) *": "அலைபேசி எண் (10 இலக்கங்கள்) *",
  "Email Address (Optional)": "மின்னஞ்சல் (விருப்பம்)",
  "Street Address, Flat / House Number *": "வீட்டு எண், தெரு முகவரி *",
  "Landmark (Optional)": "அருகிலுள்ள அடையாளம் (விருப்பம்)",
  "City *": "நகரம் *",
  "State *": "மாநிலம் *",
  "PIN Code (6 digits) *": "அஞ்சல் குறியீடு (6 இலக்கங்கள்) *",
  "Order Notes / Gift Message (Optional)": "குறிப்புகள் / பரிசுச் செய்தி (விருப்பம்)",
  "Product Description": "சேலை விவரம்",
  "Blouse Fabric & Dimensions": "ரவிக்கைத் துணி மற்றும் அளவு",
  "Wash & Heirloom Care": "பராமரிப்பு",
  "Added to Bag!": "கூடையில் சேர்க்கப்பட்டது",
  "Add to Shopping Bag": "கூடையில் சேர்க்க",
  "Out of Stock": "கையிருப்பில் இல்லை",
  "Apply coupon": "சலுகையைப் பயன்படுத்து",
  "Gift wrapping": "பரிசுப் பொதி",
  "Order total": "மொத்தத் தொகை",
  "Place order · Show GPay QR": "ஆர்டர் செய்து GPay QR பார்க்க",
  "Submit request without payment": "பணம் செலுத்தாமல் கோரிக்கையை அனுப்பு",
  "Order Request Received": "ஆர்டர் பெறப்பட்டது",
  "Shop Now": "வாங்குங்கள்",
  "Proceed to Checkout": "ஆர்டர் செய்ய",
  "Your Shopping Bag": "உங்கள் கூடை",
  "Continue Shopping": "தொடர்ந்து வாங்குங்கள்",
};
export function Text({ en }: { en: string }) {
  const lang = React.useSyncExternalStore(
    (cb) => {
      window.addEventListener("nn-choices", cb);
      return () => window.removeEventListener("nn-choices", cb);
    },
    () => localStorage.getItem("nn_lang"),
  );
  return lang === "ta" ? <span lang="ta">{words[en] || en}</span> : <>{en}</>;
}
