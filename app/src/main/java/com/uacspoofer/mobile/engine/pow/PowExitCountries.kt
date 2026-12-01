package com.uacspoofer.mobile.engine.pow

/**
 * Exit country per Psiphon-based engine. Psiphon and Psiphon + WARP both exit through
 * Psiphon's EgressRegion, but they are separate engines to the user, so each keeps its own
 * choice. WARP alone exits from Cloudflare's nearest location: no country choice there.
 * Pure; the store persists the per-mode values.
 */
object PowExitCountries {
    fun supportsCountry(exitMode: String): Boolean = exitMode != PowEngineSettings.EXIT_WARP

    /** Preference key holding [exitMode]'s own exit country. */
    fun keyFor(exitMode: String): String = "exit_country_" + exitMode

    /**
     * The exit country to use after a save. A save that only changes the exit mode (the user
     * picked another engine row) brings back that engine's own country; a save that sets a
     * country keeps it. [storedFor] returns the remembered country of a mode, or null when that
     * mode never had one (then the shared value from before per-engine memory carries over).
     */
    fun resolve(
        previous: PowEngineSettings,
        next: PowEngineSettings,
        storedFor: (String) -> String?,
    ): String {
        val modeChanged = next.exitMode != previous.exitMode
        val countryUntouched = next.exitCountryCode == previous.exitCountryCode
        if (!modeChanged || !countryUntouched) return next.exitCountryCode
        return PowRegions.normalize(storedFor(next.exitMode) ?: next.exitCountryCode)
    }
}
