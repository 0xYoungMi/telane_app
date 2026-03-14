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
