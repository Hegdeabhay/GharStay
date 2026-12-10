"""Email delivery via Brevo, with console logging fallback for local/demo dev."""
import httpx

from .config import BREVO_API_KEY, DEMO_MODE, EMAIL_FROM, FRONTEND_URL


def send_email(to_email: str, subject: str, text_body: str, html_body: str | None = None) -> bool:
    if not to_email:
        return False
    if BREVO_API_KEY:
        payload: dict = {
            "sender": {"name": "GharStay", "email": EMAIL_FROM},
            "to": [{"email": to_email}],
            "subject": subject,
            "textContent": text_body,
        }
        if html_body:
            payload["htmlContent"] = html_body
        try:
            res = httpx.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json", "Accept": "application/json"},
                json=payload,
                timeout=10,
            )
            if not (200 <= res.status_code < 300):
                print(f"[Brevo error] Status {res.status_code}: {res.text}", flush=True)
            return 200 <= res.status_code < 300
        except httpx.HTTPError as exc:
            print(f"[Brevo error] Failed to send to {to_email}: {exc}", flush=True)
            return False
    if DEMO_MODE:
        print(f"[Email Dev Console] To: {to_email} | Subject: {subject}\n{text_body}\n", flush=True)
        return True
    print(f"[Email disabled] BREVO_API_KEY not set. Would send '{subject}' to {to_email}", flush=True)
    return False


def send_verification_otp(to_email: str, otp: str, name: str = ""):
    greeting = f"Namaste {name}," if name else "Namaste,"
    text = (
        f"{greeting}\n\n"
        f"Your GharStay verification code is: {otp}\n"
        "This code expires in 10 minutes. Do not share it with anyone.\n\n"
        "Team GharStay"
    )
    send_email(to_email, "Verify your GharStay email", text)


def send_welcome_email(to_email: str, name: str = ""):
    text = (
        f"Namaste {name or 'Traveller'},\n\n"
        "Welcome to GharStay! Your email is now verified and you can explore and book homestays across India.\n\n"
        f"Visit: {FRONTEND_URL}\n\n"
        "Poora India, Apna Ghar!\nTeam GharStay"
    )
    send_email(to_email, "Welcome to GharStay", text)


def send_password_reset_email(to_email: str, token: str):
    link = f"{FRONTEND_URL}/reset-password?token={token}"
    text = (
        "Namaste,\n\n"
        "We received a request to reset your GharStay password.\n"
        f"Reset your password here: {link}\n\n"
        "This link expires in 30 minutes. If you didn't request this, you can ignore this email.\n\n"
        "Team GharStay"
    )
    send_email(to_email, "Reset your GharStay password", text)


def send_password_reset_otp(to_email: str, otp: str):
    text = (
        "Namaste,\n\n"
        f"Your GharStay password reset OTP is: {otp}\n"
        "This code expires in 5 minutes. Do not share it with anyone.\n\n"
        "Team GharStay"
    )
    send_email(to_email, "Reset your GharStay password (OTP)", text)


def send_email_changed_notice(old_email: str, new_email: str):
    if old_email:
        send_email(
            old_email,
            "Your GharStay email address was changed",
            (
                "Namaste,\n\n"
                f"Your GharStay account email was changed from {old_email} to {new_email}.\n"
                "If you did not make this change, please contact GharStay Support immediately.\n\n"
                "Team GharStay"
            ),
        )


def send_booking_confirmation_emails(booking: dict, guest: dict, host: dict, listing: dict):
    if guest.get("email"):
        send_email(
            guest["email"],
            f"Booking Confirmed: {listing['title']}",
            (
                f"Namaste {guest.get('name', 'Guest')},\n\n"
                f"Your booking #{booking['id']} at {listing['title']} ({listing['city']}, {listing['state']}) is confirmed!\n"
                f"Check-in: {booking['check_in']} (12:00 PM)\n"
                f"Check-out: {booking['check_out']} (11:00 AM)\n"
                f"Guests: {booking['guests']}\n"
                f"Total Paid: ₹{booking['total_price']}\n"
                f"Address: {listing.get('address', '')}, {listing['city']}, {listing['state']} - {listing.get('pincode', '')}\n"
                f"Host Phone: {host.get('phone') or 'Available in My Trips'}\n\n"
                "Have a wonderful stay!\nTeam GharStay"
            ),
        )
    if host.get("email"):
        send_email(
            host["email"],
            f"New Confirmed Booking: {listing['title']}",
            (
                f"Namaste {host.get('name', 'Host')},\n\n"
                f"You have a new confirmed booking #{booking['id']} for {listing['title']}.\n"
                f"Guest: {guest.get('name', 'Guest')} ({guest.get('phone') or guest.get('email')})\n"
                f"Check-in: {booking['check_in']} (12:00 PM)\n"
                f"Check-out: {booking['check_out']}\n"
                f"Your Payout: ₹{booking['host_payout']}\n\n"
                "Team GharStay"
            ),
        )


def send_cancellation_emails(booking: dict, guest: dict, host: dict, listing: dict):
    if guest.get("email"):
        send_email(
            guest["email"],
            f"Booking Cancelled: {listing['title']}",
            f"Namaste {guest.get('name', 'Guest')},\n\nYour booking #{booking['id']} at {listing['title']} ({booking['check_in']} to {booking['check_out']}) has been cancelled.\n\nTeam GharStay",
        )
    if host.get("email"):
        send_email(
            host["email"],
            f"Booking Cancelled: {listing['title']}",
            f"Namaste {host.get('name', 'Host')},\n\nBooking #{booking['id']} by {guest.get('name', 'Guest')} at {listing['title']} ({booking['check_in']} to {booking['check_out']}) was cancelled.\n\nTeam GharStay",
        )


def send_payout_email(host: dict, amount: int, booking_id: int | None = None):
    if host.get("email"):
        ref = f" for booking #{booking_id}" if booking_id else ""
        send_email(
            host["email"],
            f"Payout Sent: ₹{amount}",
            f"Namaste {host.get('name', 'Host')},\n\n₹{amount} sent to your bank{ref} ({host.get('bank_account') or 'registered account'}).\n\nTeam GharStay",
        )
