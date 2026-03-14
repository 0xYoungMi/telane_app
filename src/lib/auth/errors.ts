export function getFriendlyAuthError(message?: string): string {
    const text = (message || "").toLowerCase()

    if (text.includes("over_email_send_rate_limit")) {
        return "Too many emails were sent. Please wait a few minutes and try again."
    }
    if (text.includes("email rate limit exceeded")) {
        return "Too many emails were sent. Please wait a few minutes and try again."
    }
    if (text.includes("invalid login credentials")) {
        return "Invalid email or password."
    }
    if (text.includes("email not confirmed")) {
        return "Please verify your email before signing in."
    }
    if (text.includes("already registered")) {
        return "This email is already registered. Try signing in."
    }
    if (
        text.includes("reauthentication")
        || text.includes("reauthenticate")
        || text.includes("requires recent login")
        || text.includes("recently logged in")
        || text.includes("login is required to change password")
    ) {
        return "For security, please verify your identity and try changing your password again."
    }
    if (
        text.includes("nonce")
        || text.includes("otp")
        || text.includes("one-time password")
        || text.includes("token has expired")
        || text.includes("expired")
        || text.includes("invalid token")
        || text.includes("token is invalid")
    ) {
        return "This verification link or code is invalid or expired. Please request a new one."
    }
    if (
        text.includes("same_password")
        || text.includes("new password should be different from the old password")
    ) {
        return "New password must be different from your current password."
    }
    if (
        text.includes("weak_password")
        || text.includes("password is too weak")
        || text.includes("password does not meet")
        || text.includes("password is invalid")
    ) {
        return "Password is too weak. Use at least 8 characters with lowercase, uppercase, and a number."
    }
    if (
        text.includes("password should be")
        || text.includes("password should contain")
        || text.includes("password must")
        || text.includes("weak password")
    ) {
        return "Password must be at least 8 characters and include lowercase, uppercase, and a number."
    }

    return message || "Authentication failed. Please try again."
}

export function isStrongPassword(value: string): boolean {
    if (value.length < 8) return false
    if (!/[a-z]/.test(value)) return false
    if (!/[A-Z]/.test(value)) return false
    if (!/[0-9]/.test(value)) return false
    return true
}
