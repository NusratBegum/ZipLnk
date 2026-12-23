import type { ReactNode } from 'react'

// Stands in for @clerk/react in browser tests (see vite.config.ts next to this file), so they need no Clerk account.
// Tests describe the visitor in window.clerkTest before the page loads.
type Visitor = { user: string; token: string; fresh?: string; down?: boolean }
declare global {
  interface Window { clerkTest: Visitor }
}

const { user, token, fresh, down } = window.clerkTest
const signedIn = () => sessionStorage.getItem('signed-in') === '1'
const getToken = async (options?: { skipCache?: boolean }) => (options?.skipCache && fresh ? fresh : token)

export const ClerkProvider = ({ children }: { children: ReactNode }) => children
export const ClerkFailed = ({ children }: { children: ReactNode }) => (down ? children : null)
export const useAuth = () => ({ isLoaded: !down, isSignedIn: signedIn(), userId: signedIn() ? user : null, getToken })
export const UserButton = () => <button type="button" className="size-11">Account</button>

/** Like Google sign-in: leaves the page and comes back to the address the app asked for. */
export function SignIn({ forceRedirectUrl }: { forceRedirectUrl: string }) {
  return (
    <button
      type="button"
      className="h-12"
      onClick={() => {
        sessionStorage.setItem('signed-in', '1')
        window.location.assign(forceRedirectUrl)
      }}
    >
      Continue with Google
    </button>
  )
}
