package com.uacspoofer.mobile.engine.tor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClassicBridgesTest {
    private val obfs4 = "obfs4 192.0.2.20:443 AAAAABBBBBCCCCCDDDDDEEEEEFFFFF0000011111 cert=abc iat-mode=0"

    @Test
    fun parsesObfs4AndRejectsBrokenLines() {
        assertEquals(obfs4, ClassicBridges.parseLine("Bridge $obfs4"))
        assertEquals(obfs4, ClassicBridges.parseLine("OBFS4 192.0.2.20:443 AAAAABBBBBCCCCCDDDDDEEEEEFFFFF0000011111 cert=abc iat-mode=0"))
        assertNull(ClassicBridges.parseLine("obfs4 192.0.2.20:443 AAAAABBBBBCCCCCDDDDDEEEEEFFFFF0000011111"))
        assertNull(ClassicBridges.parseLine("meek_lite 192.0.2.2:80 AAAAABBBBBCCCCCDDDDDEEEEEFFFFF0000011111"))
        assertNull(ClassicBridges.parseLine("webtunnel 192.0.2.10:443 AAAA url=https://a.example/x"))
        assertNull(ClassicBridges.parseLine("# comment"))
        assertNull(ClassicBridges.parseLine("obfs4 nohost cert=x"))
    }

    @Test
    fun builtInBridgesAllParse() {
        val all = ClassicBridges.OBFS4_DEFAULTS + ClassicBridges.SNOWFLAKE_DEFAULTS
        assertEquals(all.size, ClassicBridges.parseAll(all.joinToString("\n")).size)
    }

    @Test
    fun torrcHasOnePluginPerFamily() {
        val lines = listOf(obfs4) + ClassicBridges.SNOWFLAKE_DEFAULTS
        val rc = ClassicBridges.torrcLines(lines, "/data/app/lib/arm64/liblyrebird.so")
        assertEquals(1, rc.count { it.startsWith("ClientTransportPlugin meek_lite,obfs2,obfs3,obfs4,scramblesuit exec ") })
        assertEquals(1, rc.count { it.startsWith("ClientTransportPlugin snowflake exec ") })
        assertEquals(lines.size, rc.count { it.startsWith("Bridge ") })
        assertTrue(ClassicBridges.summary(lines).contains("obfs4 ×1"))
        val onlySnow = ClassicBridges.torrcLines(ClassicBridges.SNOWFLAKE_DEFAULTS, "/x/liblyrebird.so")
        assertTrue(onlySnow.none { it.contains("obfs4,") })
    }
}
