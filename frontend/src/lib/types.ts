export interface User {
  id: number; name: string; phone: string | null; email: string | null; role: "guest" | "host" | "property_manager" | "admin";
  avatar_url: string; language?: string; is_verified?: boolean; email_verified: boolean; phone_verified: boolean; verification_method?: string | null;
  aadhaar_verified: boolean; kyc_requested: boolean; bank_account: string; state: string;
}
export interface Nearby { type: string; name: string; km: number }
export interface Review { id: number; rating: number; comment: string; photos: string[]; guest_name: string; created_at: string }
export interface Listing {
  id: number; host_id: number; title: string; description: string; city: string; state: string;
  price_per_night: number; max_guests: number; bedrooms: number; beds: number; bathrooms: number;
  property_type: string; category: string; amenities: string[]; food_type: string; rules: Record<string, boolean>;
  images: string[]; languages: string[]; nearby: Nearby[]; is_active: boolean; is_approved: boolean;
  rating: number; total_reviews: number; latitude: number; longitude: number; exact_location: boolean;
  address?: string; pincode?: string;
  host: { id: number; name: string; avatar_url: string; aadhaar_verified: boolean };
}
export interface ListingDetail extends Listing { reviews: Review[]; unavailable: string[] }
export interface Booking {
  id: number; listing_id: number; check_in: string; check_out: string; guests: number; nights: number;
  total_price: number; guest_fee: number; subtotal: number; status: "pending" | "confirmed" | "cancelled" | "completed";
  payment_method: string; payment_id: string | null; listing: Listing; guest_name: string;
  host_phone?: string; guest_phone?: string; host_payout?: number;
}
export interface Config {
  demo_mode: boolean; google_client_id: string; razorpay: boolean; states: string[];
}
