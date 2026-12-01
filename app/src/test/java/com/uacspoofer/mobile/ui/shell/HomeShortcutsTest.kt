package com.uacspoofer.mobile.ui.shell

import com.uacspoofer.mobile.engine.EngineMode
import com.uacspoofer.mobile.engine.pow.PowEngineSettings
import com.uacspoofer.mobile.simorgh.RecentLocation
import com.uacspoofer.mobile.simorgh.SmartLocation
import com.uacspoofer.mobile.simorgh.Target
import com.uacspoofer.mobile.simorgh.WgCandidate
import com.uacspoofer.mobile.simorgh.servers.FastRow
import com.uacspoofer.mobile.simorgh.servers.RowSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeShortcutsTest {
    private fun rec(engine: EngineMode, exit: String, picked: String = "", name: String = "", t: Long = 0) =
        RecentLocation(engine, exit, picked, "", name, t)

    private val label: (EngineMode) -> String = { it.name }

    // ── «مکان اخیر» ────────────────────────────────────────────────────────────────────────

    @Test fun connectedShowsThePreviousConnectionNotTheCurrentOne() {
        val items = listOf(rec(EngineMode.UAC_POW, "IR", t = 2), rec(EngineMode.FOXY_FIREFOX, "DE", "DE", t = 1))
        val p = recentPlace(items, homeCode = "IR", connected = true, engineLabel = label)!!
        assertEquals("DE", p.code)
        assertEquals(EngineMode.FOXY_FIREFOX, p.entry.engine)
    }

    @Test fun disconnectedShowsTheLastConnection() {
        val items = listOf(rec(EngineMode.FOXY_FIREFOX, "NL", "NL"), rec(EngineMode.XRAY_CF, "DE"))
        assertEquals("NL", recentPlace(items, "IR", connected = false, engineLabel = label)!!.code)
    }

    @Test fun neverEmptyWhenThereWasAPreviousConnection() {
        // The bug: connected over WARP (exit geolocates to IR), previous WARP session also "IR".
        val items = listOf(rec(EngineMode.UAC_POW, "IR", t = 2), rec(EngineMode.UAC_POW, "IR", "", t = 1))
        val p = recentPlace(items, "IR", connected = true, engineLabel = label)
        assertEquals("", p!!.code)
        assertEquals("UAC_POW", p.title)
        val direct = recentPlace(listOf(rec(EngineMode.XRAY_CF, "DE"), rec(EngineMode.UAC_DIRECT, "IR")), "IR", connected = true, engineLabel = label)
        assertEquals("مستقیم (بدون سرور)", direct!!.title)
        val cfg = recentPlace(listOf(rec(EngineMode.XRAY_CF, "", name = "my-config")), "IR", connected = false, engineLabel = label)
        assertEquals("my-config", cfg!!.title)
    }

    @Test fun onlyTheCurrentConnectionMeansNoRecentYet() {
        assertNull(recentPlace(listOf(rec(EngineMode.FOXY_FIREFOX, "DE", "DE")), "IR", connected = true, engineLabel = label))
        assertNull(recentPlace(emptyList(), "IR", connected = false, engineLabel = label))
    }

    @Test fun homeCountryIsNeverShownAsTheRecentPlace() {
        val p = recentPlace(listOf(rec(EngineMode.TOR_WEBTUNNEL, "IR", "IR")), "IR", connected = false, engineLabel = label)
        assertEquals("", p!!.code)
    }

    // ── «مکان هوشمند» ──────────────────────────────────────────────────────────────────────

    private val rows = listOf(
        FastRow("foxy:RE", EngineMode.FOXY_FIREFOX, RowSource.RUBAH, "RE", "RE", "Firefox", pingMs = 114),
        FastRow("foxy:DE", EngineMode.FOXY_FIREFOX, RowSource.RUBAH, "DE", "DE", "Firefox", pingMs = 180),
        FastRow("cfg:a", EngineMode.XRAY_CF, RowSource.CONFIG, "NL", "cfg-a", "Xray", profileId = "a", pingMs = 300),
        FastRow("cfg:b", EngineMode.XRAY_CF, RowSource.CONFIG, "FI", "cfg-b", "Xray", profileId = "b", pingMs = 250),
        FastRow("live:uac_pow", EngineMode.UAC_POW, RowSource.LIVE, "IR", "IR", "WARP", pingMs = 90),
    )

    private fun pick(engine: EngineMode, auto: Boolean = false, wg: List<WgCandidate> = emptyList(), exit: String = PowEngineSettings.EXIT_WARP) =
        SmartLocation.pick(engine, auto, rows, wg, exit, "IR") { it }

    @Test fun warpNeverGetsAMozillaCountry() {
        val p = pick(EngineMode.UAC_POW)!!
        assertEquals(SmartLocation.WARP_LABEL, p.title)
        assertEquals(Target(EngineMode.UAC_POW, ""), p.target)
        assertEquals("", p.code)
        assertEquals("خودکار (سریع‌ترین)", pick(EngineMode.UAC_POW, exit = PowEngineSettings.EXIT_PSIPHON)!!.title)
    }

    @Test fun eachEnginePicksFromItsOwnPlaces() {
        val foxy = pick(EngineMode.FOXY_FIREFOX)!!
        assertEquals(Target(EngineMode.FOXY_FIREFOX, "RE"), foxy.target)
        val xray = pick(EngineMode.XRAY_CF)!!
        assertEquals(Target(EngineMode.XRAY_CF, "", "b"), xray.target)
        assertEquals("cfg-b", xray.title)
        assertEquals(Target(EngineMode.TOR_WEBTUNNEL, ""), pick(EngineMode.TOR_WEBTUNNEL)!!.target)
        assertEquals(Target(EngineMode.UAC_DIRECT, ""), pick(EngineMode.UAC_DIRECT)!!.target)
    }

    @Test fun windscribePicksTheBestHandshake() {
        val wg = listOf(WgCandidate("wsapi-1", "US", "Atlanta", 220), WgCandidate("wsapi-2", "DE", "Frankfurt", 95), WgCandidate("wsapi-3", "FR", "Paris", null))
        val p = pick(EngineMode.WIREGUARD, wg = wg)!!
        assertEquals(Target(EngineMode.WIREGUARD, "DE", "wsapi-2"), p.target)
        assertTrue(p.measured)
        val unmeasured = pick(EngineMode.WIREGUARD, wg = wg.map { it.copy(pingMs = null) })!!
        assertFalse(unmeasured.measured)
        assertEquals("wsapi-1", unmeasured.target.profileId)
        assertNull(pick(EngineMode.WIREGUARD))
    }

    @Test fun autoEngineSkipsExitsInTheUsersCountry() {
        val p = pick(EngineMode.XRAY_CF, auto = true)!!
        assertEquals(Target(EngineMode.FOXY_FIREFOX, "RE"), p.target) // 114 ms beats the 90 ms WARP row in IR
    }

    @Test fun warpHomeExitLabel() {
        assertTrue(SmartLocation.isWarpHomeExit(EngineMode.UAC_POW, PowEngineSettings.EXIT_WARP, "IR", "IR"))
        assertFalse(SmartLocation.isWarpHomeExit(EngineMode.UAC_POW, PowEngineSettings.EXIT_PSIPHON, "IR", "IR"))
        assertFalse(SmartLocation.isWarpHomeExit(EngineMode.UAC_POW, PowEngineSettings.EXIT_WARP, "DE", "IR"))
        assertFalse(SmartLocation.isWarpHomeExit(EngineMode.FOXY_FIREFOX, PowEngineSettings.EXIT_WARP, "IR", "IR"))
    }
}
