"""Demo data. Every host, guest, review and verification badge here is fictional sample data."""
from datetime import datetime, timedelta, timezone

from pymongo.database import Database

from .config import today_ist
from .database import next_id
from .models import now_utc
from .security import hash_secret
from .services import price_breakdown


def unsplash(photo_id: str) -> str:
    return f"https://images.unsplash.com/photo-{photo_id}?auto=format&fit=crop&w=1200&q=70"


PHOTOS = {
    "heritage": ["1524492412937-b28074a5d7da", "1477587458883-47145ed94245", "1599661046289-e31897846e41"],
    "desert": ["1473580044384-7ba9967e16a0", "1509316785289-025f5b846b35", "1451337516015-6b6e9a44a8a3"],
    "water": ["1602216056096-3b40cc0c9944", "1593693397690-362cb9666fc2", "1506905925346-21bda4d32df4"],
    "hills": ["1506905925346-21bda4d32df4", "1464822759023-fed622ff2c3b", "1470071459604-3b5ec3a7fe05"],
    "snow": ["1483728642387-6c3bdd6c93e5", "1519681393784-d120267933ba", "1454496522488-7a8e488e8606"],
    "beach": ["1507525428034-b723cf961d3e", "1512343879784-a960bf40e7f2", "1519046904884-53103b34b206"],
    "green": ["1441974231531-c6227db76b6e", "1470071459604-3b5ec3a7fe05", "1500382017468-9049fed747ef"],
}
ROOMS = ["1566073771259-6a8506099945", "1522708323590-d24dbb6b0267", "1505693416388-ac5ce068fe85",
         "1493809842364-78817add7ffb", "1512917774080-9991f1c4c750"]

STAYS = [
    ("Jaipur Haveli", "Jaipur", "Rajasthan", "302002", 26.9239, 75.8267, 2500, "Mahendra Singh Shekhawat", "homestay", "desert", "veg", ["Hindi", "English", "Rajasthani"], "heritage", ("Govind Dev Ji Temple", 1.2), ("Jaipur Junction", 4.5)),
    ("Jodhpur Blue House", "Jodhpur", "Rajasthan", "342001", 26.2967, 73.0187, 1800, "Kavita Purohit", "homestay", "desert", "jain", ["Hindi", "English"], "heritage", ("Chamunda Mataji Temple", 1.5), ("Jodhpur Junction", 2.3)),
    ("Jaisalmer Desert Camp", "Jaisalmer", "Rajasthan", "345001", 26.8350, 70.5400, 3000, "Salim Khan", "cottage", "desert", "both", ["Hindi", "English", "Rajasthani"], "desert", ("Jain Temples, Jaisalmer Fort", 42), ("Jaisalmer Station", 41)),
    ("Udaipur Lake View", "Udaipur", "Rajasthan", "313001", 24.5794, 73.6830, 3500, "Neha Mewara", "villa", "village", "veg", ["Hindi", "English"], "heritage", ("Jagdish Temple", 0.5), ("Udaipur City Station", 3)),
    ("Alleppey Houseboat", "Alappuzha", "Kerala", "688013", 9.4981, 76.3388, 4500, "Thomas Kurian", "houseboat", "backwaters", "non-veg", ["Malayalam", "English", "Hindi"], "water", ("Mullakkal Temple", 2), ("Alappuzha Station", 4)),
    ("Munnar Tea Garden Stay", "Munnar", "Kerala", "685612", 10.0889, 77.0595, 2200, "Lakshmi Menon", "farmstay", "tea_garden", "both", ["Malayalam", "Tamil", "English"], "green", ("Subramanya Temple", 2.5), ("Aluva Station", 108)),
    ("Wayanad Treehouse", "Wayanad", "Kerala", "673121", 11.6854, 76.1320, 2800, "Anil Varghese", "treehouse", "hills", "both", ["Malayalam", "English"], "green", ("Thirunelli Temple", 35), ("Kozhikode Station", 76)),
    ("Kochi Heritage Home", "Kochi", "Kerala", "682001", 9.9658, 76.2421, 1800, "Mary Joseph", "homestay", "beach", "non-veg", ["Malayalam", "English"], "water", ("Pazhayannur Temple", 2), ("Ernakulam Junction", 12)),
    ("Manali Cottage", "Manali", "Himachal Pradesh", "175131", 32.2432, 77.1892, 2000, "Rohit Thakur", "cottage", "snow", "both", ["Hindi", "English", "Pahari"], "snow", ("Hadimba Temple", 1.5), ("Joginder Nagar Station", 160)),
    ("Shimla Homestay", "Shimla", "Himachal Pradesh", "171001", 31.1048, 77.1734, 1500, "Sunita Verma", "homestay", "hills", "veg", ["Hindi", "English"], "hills", ("Jakhoo Temple", 2), ("Shimla Station", 1.8)),
    ("Dharamshala Mountain View", "Dharamshala", "Himachal Pradesh", "176219", 32.2396, 76.3239, 1700, "Tenzin Dolma", "homestay", "hills", "both", ["Hindi", "English", "Tibetan"], "hills", ("Bhagsunag Temple", 2), ("Pathankot Station", 88)),
    ("Spiti Homestay", "Kaza", "Himachal Pradesh", "172114", 32.2276, 78.0710, 1200, "Dorje Chhering", "homestay", "village", "veg", ["Hindi", "Bhoti", "English"], "snow", ("Key Monastery", 14), ("Joginder Nagar Station", 300)),
    ("Rishikesh Ganga View", "Rishikesh", "Uttarakhand", "249304", 30.1290, 78.3270, 1600, "Prakash Rawat", "homestay", "temple", "veg", ["Hindi", "English", "Garhwali"], "water", ("Trayambakeshwar Temple", 0.8), ("Yog Nagari Rishikesh Station", 6)),
    ("Nainital Lake View", "Nainital", "Uttarakhand", "263001", 29.3919, 79.4542, 2000, "Deepa Bisht", "cottage", "hills", "both", ["Hindi", "English", "Kumaoni"], "hills", ("Naina Devi Temple", 1), ("Kathgodam Station", 34)),
    ("Mussoorie Hills Retreat", "Mussoorie", "Uttarakhand", "248179", 30.4598, 78.0644, 1800, "Vikram Negi", "cottage", "hills", "veg", ["Hindi", "English"], "hills", ("Jwala Devi Temple", 8), ("Dehradun Station", 34)),
    ("North Goa Villa", "Candolim", "Goa", "403515", 15.5183, 73.7629, 4000, "Savio Fernandes", "villa", "beach", "non-veg", ["Konkani", "English", "Hindi"], "beach", ("Shantadurga Temple, Dhargal", 28), ("Thivim Station", 20)),
    ("South Goa Beach Hut", "Palolem", "Goa", "403702", 15.0100, 74.0232, 2500, "Maria D'Souza", "cottage", "beach", "both", ["Konkani", "English"], "beach", ("Mallikarjun Temple", 7), ("Canacona Station", 3)),
    ("Anjuna Homestay", "Anjuna", "Goa", "403509", 15.5736, 73.7400, 2000, "Rajesh Naik", "homestay", "beach", "both", ["Konkani", "Hindi", "English", "Marathi"], "beach", ("Bodgeshwar Temple", 7), ("Thivim Station", 18)),
    ("Coorg Coffee Estate", "Madikeri", "Karnataka", "571201", 12.4244, 75.7382, 2600, "Ponnamma Cariappa", "farmstay", "hills", "both", ["Kannada", "Kodava", "English"], "green", ("Omkareshwara Temple", 1.5), ("Mysuru Junction", 120)),
    ("Hampi Heritage Stay", "Hampi", "Karnataka", "583239", 15.3350, 76.4600, 1400, "Basavaraj Patil", "homestay", "temple", "veg", ["Kannada", "Hindi", "English", "Telugu"], "heritage", ("Virupaksha Temple", 0.4), ("Hosapete Junction", 13)),
    ("Chikmagalur Homestay", "Chikkamagaluru", "Karnataka", "577101", 13.3161, 75.7720, 1900, "Shruthi Gowda", "farmstay", "hills", "both", ["Kannada", "English"], "green", ("Kodandarama Temple", 6), ("Kadur Station", 40)),
    ("Ooty Tea Estate Bungalow", "Ooty", "Tamil Nadu", "643001", 11.4102, 76.6950, 2100, "Senthil Kumar", "cottage", "tea_garden", "both", ["Tamil", "English", "Kannada"], "green", ("Mariamman Temple", 1.5), ("Udagamandalam Station", 2)),
    ("Pondicherry French House", "Puducherry", "Puducherry", "605001", 11.9338, 79.8359, 2300, "Priya Raman", "villa", "beach", "both", ["Tamil", "French", "English"], "beach", ("Manakula Vinayagar Temple", 0.6), ("Puducherry Station", 1.2)),
    ("Srinagar Houseboat", "Srinagar", "Jammu and Kashmir", "190001", 34.1106, 74.8683, 5000, "Ghulam Nabi Dar", "houseboat", "backwaters", "non-veg", ["Kashmiri", "Urdu", "Hindi", "English"], "water", ("Shankaracharya Temple", 4), ("Srinagar Station", 12)),
    ("Gulmarg Snow Cottage", "Gulmarg", "Jammu and Kashmir", "193403", 34.0484, 74.3805, 4500, "Firdous Ahmad", "cottage", "snow", "non-veg", ["Kashmiri", "Hindi", "English"], "snow", ("Maharani Temple", 0.5), ("Baramulla Station", 40)),
    ("Darjeeling Tea Garden Home", "Darjeeling", "West Bengal", "734101", 27.0410, 88.2663, 2000, "Anjali Pradhan", "homestay", "tea_garden", "both", ["Nepali", "Bengali", "Hindi", "English"], "green", ("Mahakal Temple", 1), ("Darjeeling Station", 1.5)),
    ("Sundarbans Village Stay", "Gosaba", "West Bengal", "743370", 22.1650, 88.8070, 1300, "Subrata Mondal", "homestay", "village", "non-veg", ["Bengali", "Hindi"], "water", ("Bonbibi Temple", 2), ("Canning Station", 50)),
    ("Shillong Homestay", "Shillong", "Meghalaya", "793001", 25.5788, 91.8933, 1500, "Ibahun Lyngdoh", "homestay", "hills", "non-veg", ["Khasi", "English", "Hindi"], "green", ("Lady Hydari Park (landmark)", 1.5), ("Guwahati Station", 100)),
    ("Gangtok Mountain Stay", "Gangtok", "Sikkim", "737101", 27.3314, 88.6138, 1700, "Pema Bhutia", "homestay", "snow", "both", ["Nepali", "Hindi", "English"], "snow", ("Thakurbari Temple", 0.5), ("New Jalpaiguri Station", 120)),
    ("Kutch Rann Stay", "Dhordo", "Gujarat", "370510", 23.8260, 69.5200, 2200, "Hiralben Ahir", "cottage", "desert", "jain", ["Gujarati", "Hindi", "Kutchi"], "desert", ("Kalo Dungar Dattatreya Temple", 45), ("Bhuj Station", 80)),
]

EXPERIENCES = [
    ("Rajasthani Cooking Class", "Jaipur", "Rajasthan", 1200, 0, "3 hours", "food", "1596797038530-2c107229654b", "Cook dal baati churma and gatte ki sabzi in a family kitchen."),
    ("Assam Tea Tasting", "Jorhat", "Assam", 900, 5, "2 hours", "food", "1597318181409-cf64d0b5d8a2", "Walk the garden, then taste orthodox and CTC teas side by side."),
    ("Houseboat Day Cruise", "Alappuzha", "Kerala", 2500, 4, "6 hours", "culture", "1602216056096-3b40cc0c9944", "Drift through the backwaters with a Kerala lunch on board."),
    ("Himalayan Day Trek", "Manali", "Himachal Pradesh", 1500, 8, "7 hours", "trek", "1551632811-561732d1e306", "Guided forest and meadow trail with a packed pahadi lunch."),
    ("Yakshagana Evening", "Udupi", "Karnataka", 800, 19, "3 hours", "culture", "1583089892943-e02e5b017b6a", "Watch the green room make-up, then the night performance."),
    ("Pottery in Kutch", "Bhuj", "Gujarat", 700, 29, "2.5 hours", "culture", "1565193566173-7a0ee3dbe261", "Shape and paint clay with a village potter family."),
]

AMENITIES = ["WiFi", "Hot Water", "Parking", "Home Food", "Kitchen", "Power Backup", "AC", "Bonfire", "Garden", "TV"]
GUESTS = ["Demo Guest Asha", "Demo Guest Ravi", "Demo Guest Meera"]
COMMENTS = [
    "Sample review: warm hosts and lovely home food.",
    "Sample review: clean rooms and a great view.",
    "Sample review: easy to find and very peaceful.",
]


def _user_doc(
    name: str, phone: str | None = None, email: str | None = None, password_hash: str | None = None,
    role: str = "guest", state: str = "", is_verified: bool = True, email_verified: bool = True,
    phone_verified: bool = True, verification_method: str | None = "email",
    aadhaar_verified: bool = False, kyc_requested: bool = False, bank_account: str = "",
) -> dict:
    return {
        "id": next_id("users"),
        "name": name,
        "phone": phone,
        "email": email,
        "password_hash": password_hash,
        "role": role,
        "avatar_url": "",
        "is_verified": is_verified,
        "email_verified": email_verified,
        "phone_verified": phone_verified,
        "verification_method": verification_method,
        "aadhaar_verified": aadhaar_verified,
        "kyc_requested": kyc_requested,
        "bank_account": bank_account,
        "language": "en",
        "state": state,
        "status": "active",
        "theme": "light",
        "mfa_enabled": False,
        "notification_prefs": {"email": True, "in_app": True},
        "created_at": now_utc(),
    }


def seed(db: Database) -> bool:
    if db.users.count_documents({}) > 0:
        return False

    demo_pw = hash_secret("password123")
    admin = _user_doc("GharStay Admin", phone="9000000000", email="admin@gharstay.in", password_hash=demo_pw, role="admin")
    guest = _user_doc("Demo Guest Asha", phone="9000000001", email="asha@gharstay.in", password_hash=demo_pw, role="guest")
    others = [
        _user_doc(n, phone=f"900000000{i + 2}", email=f"guest{i + 2}@gharstay.in", password_hash=demo_pw)
        for i, n in enumerate(GUESTS[1:])
    ]
    pending = _user_doc(
        "Demo New Host", phone="9000000009", email="newhost@gharstay.in", password_hash=demo_pw,
        role="host", state="Odisha", kyc_requested=True,
    )
    manager = _user_doc(
        "Jaipur Stays Manager", phone="9700000000", email="manager@gharstay.in", password_hash=demo_pw,
        role="property_manager", state="Rajasthan",
    )
    hosts = [
        _user_doc(
            s[7], phone=f"98000000{i:02d}", email=f"host{i}@gharstay.in", password_hash=demo_pw,
            role="host", state=s[2], aadhaar_verified=True, bank_account="XXXXXX0000",
        )
        for i, s in enumerate(STAYS)
    ]
    db.users.insert_many([admin, guest, *others, pending, manager, *hosts])

    listings = []
    for i, (title, city, state, pin, lat, lng, price, _, ptype, cat, food, langs, theme, temple, station) in enumerate(STAYS):
        pool = PHOTOS[theme]
        photos = [pool[i % 3], ROOMS[i % 5], pool[(i + 1) % 3], ROOMS[(i + 2) % 5], ROOMS[(i + 4) % 5]]
        extra = ["AC"] if cat in ("beach", "desert", "temple") else ["Bonfire"]
        amenities = sorted({
            "Hot Water", "Home Food", AMENITIES[i % 3], "Parking" if i % 2 else "WiFi",
            "Garden" if ptype != "houseboat" else "Power Backup", *extra,
        })
        listing = {
            "id": next_id("listings"),
            "host_id": hosts[i]["id"],
            "manager_id": manager["id"] if i < 6 else None,
            "title": title,
            "description": (
                f"{title} is a family-run {ptype} in {city}, {state}. Wake up to local views, "
                "eat home-cooked food and let your hosts show you around like a neighbour would."
            ),
            "city": city,
            "state": state,
            "pincode": pin,
            "address": f"Demo address {i + 1}, {city}",
            "latitude": lat,
            "longitude": lng,
            "location": {"type": "Point", "coordinates": [lng, lat]},
            "price_per_night": price,
            "max_guests": 2 + i % 5,
            "bedrooms": 1 + i % 3,
            "beds": 1 + i % 4,
            "bathrooms": 1 + i % 2,
            "property_type": ptype,
            "category": cat,
            "amenities": amenities,
            "food_type": food,
            "rules": {"bachelors_allowed": i % 4 != 1, "smoking_allowed": i % 7 == 2, "pets_allowed": i % 3 == 0},
            "images": [unsplash(p) for p in photos],
            "languages": langs,
            "nearby": [
                {"type": "Temple", "name": temple[0], "km": temple[1]},
                {"type": "Railway Station", "name": station[0], "km": station[1]},
            ],
            "is_active": True,
            "is_approved": True,
            "rating": 0.0,
            "total_reviews": 0,
            "district": city,
            "check_in_time": "12:00",
            "check_out_time": "11:00",
            "cancellation_policy": "flexible",
            "google_maps_link": f"https://maps.google.com/?q={lat},{lng}",
            "created_at": now_utc(),
        }
        listings.append(listing)
    db.listings.insert_many(listings)

    # Seed default room_type and nearby place for each listing
    room_types_to_insert = []
    places_to_insert = []
    prop_places_to_insert = []
    for i, l in enumerate(listings):
        room_types_to_insert.append({
            "id": next_id("room_types"),
            "property_id": l["id"],
            "name": "Deluxe Room" if l["price_per_night"] >= 2500 else "Standard Room",
            "description": f"Spacious {l['property_type']} accommodation in {l['city']}.",
            "total_inventory": max(1, l["bedrooms"]),
            "max_guests": l["max_guests"],
            "adults": l["max_guests"],
            "children": 1,
            "price_per_night": l["price_per_night"],
            "bed_type": "Queen" if l["price_per_night"] >= 2500 else "Double",
            "room_size": "250 sq ft",
            "bathroom_type": "Private",
            "amenities": l["amenities"],
            "images": l["images"][:3],
            "created_at": now_utc(),
        })
        temple = STAYS[i][13]
        place_id = next_id("places")
        places_to_insert.append({
            "id": place_id,
            "name": temple[0],
            "normalized_name": temple[0].strip().lower(),
            "category": "Cultural",
            "subcategory": "Temples",
            "description": f"Popular landmark near {l['title']} in {l['city']}.",
            "address": f"Near {l['city']}, {l['state']}",
            "pincode": l["pincode"],
            "city": l["city"],
            "district": l["city"],
            "state": l["state"],
            "latitude": round(l["latitude"] + 0.01, 6),
            "longitude": round(l["longitude"] + 0.01, 6),
            "location": {"type": "Point", "coordinates": [round(l["longitude"] + 0.01, 6), round(l["latitude"] + 0.01, 6)]},
            "google_maps_link": f"https://maps.google.com/?q={l['latitude'] + 0.01},{l['longitude'] + 0.01}",
            "opening_time": "06:00",
            "closing_time": "20:00",
            "weekly_holidays": "None",
            "entry_fee": "Free",
            "images": [l["images"][0]],
            "approval_status": "approved",
            "created_by": admin["id"],
            "created_at": now_utc(),
        })
        prop_places_to_insert.append({
            "property_id": l["id"],
            "place_id": place_id,
            "added_by": l["host_id"],
            "created_at": now_utc(),
        })
    db.room_types.insert_many(room_types_to_insert)
    db.places.insert_many(places_to_insert)
    db.property_places.insert_many(prop_places_to_insert)

    people = [guest, *others]
    today = today_ist()
    bookings_to_insert = []
    reviews_to_insert = []
    for i, listing in enumerate(listings):
        person = people[i % 3]
        start = today - timedelta(days=10 + i * 5)
        price = price_breakdown(listing["price_per_night"], 2)
        bookings_to_insert.append({
            "id": next_id("bookings"),
            "listing_id": listing["id"],
            "guest_id": person["id"],
            "check_in": start.isoformat(),
            "check_out": (start + timedelta(2)).isoformat(),
            "guests": 2,
            "status": "completed",
            "payment_method": "upi",
            "payment_id": f"pay_seed_{i}",
            "order_id": None,
            "total_price": price["total_price"],
            "platform_fee": price["platform_fee"],
            "host_payout": price["host_payout"],
            "created_at": datetime.combine(start - timedelta(days=7), datetime.min.time(), tzinfo=timezone.utc),
        })
        if i != 0:
            rating = 4 if i % 3 == 0 else 5
            reviews_to_insert.append({
                "id": next_id("reviews"),
                "listing_id": listing["id"],
                "guest_id": person["id"],
                "rating": rating,
                "comment": COMMENTS[i % 3],
                "photos": [],
                "created_at": now_utc(),
            })
            db.listings.update_one({"id": listing["id"]}, {"$set": {"rating": float(rating), "total_reviews": 1}})

    if bookings_to_insert:
        db.bookings.insert_many(bookings_to_insert)
    if reviews_to_insert:
        db.reviews.insert_many(reviews_to_insert)

    exp_docs = [
        {
            "id": next_id("experiences"),
            "title": title,
            "city": city,
            "state": state,
            "price": price,
            "host_id": hosts[host_idx]["id"],
            "duration": duration,
            "category": cat,
            "description": desc,
            "image": unsplash(photo),
        }
        for title, city, state, price, host_idx, duration, cat, photo, desc in EXPERIENCES
    ]
    db.experiences.insert_many(exp_docs)

    db.manager_subscriptions.insert_one({
        "id": next_id("manager_subscriptions"),
        "manager_id": manager["id"],
        "plan": "pro",
        "price": 999,
        "listings_limit": 50,
        "created_at": now_utc(),
    })
    db.manager_settings.insert_one({
        "id": next_id("manager_settings"),
        "manager_id": manager["id"],
        "slug": "jaipur-stays",
        "brand_name": "Jaipur Stays & Heritage Villas",
        "rules": {
            "rule_booking_checkin_msg": True,
            "rule_checkout_cleaning_task": True,
            "rule_pre_checkin_otp": True,
            "rule_checkout_review_request": True,
        },
        "auto_reply_after_10pm": True,
        "updated_at": now_utc(),
    })

    channels = ["gharstay", "airbnb", "booking"]
    sample_msgs = [
        "Hi! What time is check-in and is parking available?",
        "Hello, can we get early check-in around 10 AM?",
        "Namaste! Please share the WiFi password and Google Map pin.",
    ]
    for idx in range(3):
        l = listings[idx]
        p = price_breakdown(l["price_per_night"], 2)
        b_in = today + timedelta(days=2 + idx * 3)
        b_id = next_id("bookings")
        db.bookings.insert_one({
            "id": b_id,
            "listing_id": l["id"],
            "guest_id": people[idx % 3]["id"],
            "check_in": b_in.isoformat(),
            "check_out": (b_in + timedelta(2)).isoformat(),
            "guests": 2,
            "status": "confirmed" if idx < 2 else "pending",
            "payment_method": "upi",
            "payment_id": f"pay_mgr_{idx}",
            "order_id": None,
            "total_price": p["total_price"],
            "platform_fee": p["platform_fee"],
            "host_payout": p["host_payout"],
            "created_at": now_utc(),
        })
        db.messages.insert_one({
            "id": next_id("messages"),
            "booking_id": b_id,
            "sender_id": people[idx % 3]["id"],
            "channel": channels[idx],
            "is_read": False,
            "message": sample_msgs[idx],
            "created_at": now_utc(),
        })
        db.cleaning_tasks.insert_one({
            "id": next_id("cleaning_tasks"),
            "listing_id": l["id"],
            "booking_id": b_id,
            "cleaner_name": ["Ramesh Kumar", "Sita Devi", "Mohan Lal"][idx],
            "cleaner_phone": ["9811111111", "9822222222", "9833333333"][idx],
            "status": ["todo", "in_progress", "done"][idx],
            "created_at": now_utc(),
        })
    return True
