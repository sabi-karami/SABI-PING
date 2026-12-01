package com.uacspoofer.mobile.engine.foxy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.json.JSONObject
import org.junit.Test

class FoxySpeedPlanTest {
    @Test fun autoOrderStartsWithLastGoodThenH2H3H1() {
        assertEquals(listOf(2, 3, 1), FoxyLastGood.versionOrder(FoxyProtocol.AUTO, null))
        assertEquals(listOf(3, 2, 1), FoxyLastGood.versionOrder(FoxyProtocol.AUTO, 3))
        assertEquals(listOf(1, 2, 3), FoxyLastGood.versionOrder(FoxyProtocol.AUTO, 1))
        assertEquals(listOf(FoxyProtocol.entries.first { it != FoxyProtocol.AUTO }.version),
            FoxyLastGood.versionOrder(FoxyProtocol.entries.first { it != FoxyProtocol.AUTO }, 3))
    }

    @Test fun passIsReusedUntilShortlyBeforeExpiry() {
        val now = 1_000_000_000_000L
        FoxyPassCache.put("a@b", ProxyPass("t", expiresAtEpochSeconds = now / 1000 + 3600))
        assertNotNull(FoxyPassCache.fresh("a@b", now))
        assertNull(FoxyPassCache.fresh("other@b", now))
        assertNull(FoxyPassCache.fresh("a@b", now + 3600_000L - 60_000L))
        FoxyPassCache.clear()
        assertNull(FoxyPassCache.fresh("a@b", now))
    }

    private fun config(version: Int) = JSONObject(FoxyBoxConfig.build(
        candidate = ProxyCandidate("x.m1.fastly-masque.net", 2499, "DE", "Germany"),
        edgeAddress = null, version = version, proxyPass = "p", listenPort = 1080, paused = false, directDomains = emptyList(),
    ))

    @Test fun noRejectRuleAndNoHttp3StreamOptions() {
        for (v in listOf(1, 2, 3)) {
            val c = config(v)
            assertTrue(!c.getJSONObject("route").getJSONArray("rules").toString().contains("reject"))
        }
        val h3 = config(3).getJSONArray("outbounds").getJSONObject(0)
        assertTrue(!h3.has("keep_alive_period") && !h3.has("stream_receive_window"))
    }
}
