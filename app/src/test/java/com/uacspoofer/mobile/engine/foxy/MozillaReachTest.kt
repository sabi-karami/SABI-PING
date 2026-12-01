package com.uacspoofer.mobile.engine.foxy

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MozillaReachTest {
    /** A minimal but well-formed TLS 1.2-framed ClientHello with an SNI extension. */
    private fun clientHello(host: String): ByteArray {
        val name = host.toByteArray()
        val sni = ByteArrayOutputStream().apply {
            val listLen = 3 + name.size
            write(0); write(0) // type server_name
            write(((listLen + 2) ushr 8) and 0xFF); write((listLen + 2) and 0xFF)
            write((listLen ushr 8) and 0xFF); write(listLen and 0xFF)
            write(0) // host_name
            write((name.size ushr 8) and 0xFF); write(name.size and 0xFF)
            write(name)
        }.toByteArray()
        val body = ByteArrayOutputStream().apply {
            write(3); write(3) // client_version
            write(ByteArray(32)) // random
            write(0) // session id
            write(0); write(2); write(0x13); write(0x01) // one cipher suite
            write(1); write(0) // null compression
            write((sni.size ushr 8) and 0xFF); write(sni.size and 0xFF)
            write(sni)
        }.toByteArray()
        val hs = byteArrayOf(1, 0, ((body.size ushr 8) and 0xFF).toByte(), (body.size and 0xFF).toByte()) + body
        return byteArrayOf(0x16, 3, 1, ((hs.size ushr 8) and 0xFF).toByte(), (hs.size and 0xFF).toByte()) + hs
    }

    @Test fun findsTheSni() {
        val rec = clientHello("accounts.firefox.com")
        val (off, len) = ClientHelloSplit.sniRange(rec)!!
        assertEquals("accounts.firefox.com", String(rec, 5 + off, len))
    }

    @Test fun recordSplitIsTwoValidRecordsCutInsideTheSni() {
        val rec = clientHello("accounts.firefox.com")
        val pieces = ClientHelloSplit.recordPieces(rec)
        assertEquals(2, pieces.size)
        val payload = ByteArrayOutputStream()
        pieces.forEach { p ->
            assertEquals(0x16, p[0].toInt()); assertEquals(3, p[1].toInt())
            val len = ((p[3].toInt() and 0xFF) shl 8) or (p[4].toInt() and 0xFF)
            assertEquals(p.size - 5, len)
            payload.write(p, 5, len)
        }
        assertArrayEquals(rec.copyOfRange(5, rec.size), payload.toByteArray())
        val firstText = String(pieces[0], Charsets.ISO_8859_1)
        assertTrue(!firstText.contains("accounts.firefox.com"))
    }

    @Test fun tcpSplitKeepsBytesAndCutsTheSni() {
        val rec = clientHello("vpn.mozilla.org")
        val pieces = ClientHelloSplit.tcpPieces(rec)
        assertEquals(2, pieces.size)
        assertArrayEquals(rec, pieces[0] + pieces[1])
        assertTrue(!String(pieces[0], Charsets.ISO_8859_1).contains("vpn.mozilla.org"))
        assertTrue(!String(pieces[1], Charsets.ISO_8859_1).contains("vpn.mozilla.org"))
    }

    @Test fun nonTlsIsLeftAlone() {
        val raw = "GET / HTTP/1.1\r\n\r\n".toByteArray()
        assertEquals(1, ClientHelloSplit.recordPieces(raw).size)
        assertNull(ClientHelloSplit.sniRange(raw))
    }

    @Test fun readsOneWholeRecord() {
        val rec = clientHello("a.example")
        val got = ClientHelloSplit.readRecord(ByteArrayInputStream(rec + byteArrayOf(9, 9)))
        assertArrayEquals(rec, got)
    }

    @Test fun parsesConnect() {
        assertEquals("accounts.firefox.com" to 443, ClientHelloSplit.parseConnect("CONNECT accounts.firefox.com:443 HTTP/1.1\r\nHost: x\r\n\r\n"))
        assertNull(ClientHelloSplit.parseConnect("GET http://x/ HTTP/1.1\r\n\r\n"))
        assertNull(ClientHelloSplit.parseConnect("CONNECT nohost HTTP/1.1\r\n\r\n"))
    }

    @Test fun emailCodeStep() {
        assertEquals("123456", FxaVerify.normalizeCode("123 456"))
        assertEquals("123456", FxaVerify.normalizeCode("۱۲۳۴۵۶"))
        assertNull(FxaVerify.normalizeCode("12a456"))
        assertNull(FxaVerify.normalizeCode("123"))
        assertEquals(
            "https://api.accounts.firefox.com/v1/session/verify_code",
            FxaVerify.endpoint("https://api.accounts.firefox.com/v1/recovery_email/status", "session/verify_code"),
        )
        assertEquals("""{"code":"123456"}""", FxaVerify.verifyBody("123456").toString())
        assertEquals("123456", JSONObject(FxaVerify.verifyBody("123456").toString()).getString("code"))
    }

    @Test fun firefoxProtocolOrder() {
        assertEquals(listOf(2, 1, 3), FirefoxIpProtection.versionOrder(FoxyProtocol.AUTO, 0))
        assertEquals(listOf(2, 1, 3), FirefoxIpProtection.versionOrder(FoxyProtocol.AUTO, 3))
        assertEquals(listOf(1, 2, 3), FirefoxIpProtection.versionOrder(FoxyProtocol.AUTO, 1))
        assertEquals(listOf(3), FirefoxIpProtection.versionOrder(FoxyProtocol.H3, 2))
    }

    @Test fun browserSignInDeepLink() {
        assertEquals("abc123", MozillaBrowserLogin.codeFromDeepLink("mozilla-vpn://login/success?code=abc123"))
        assertEquals("abc123", MozillaWg.codeFromRedirect("mozilla-vpn://login/success?code=abc123"))
        assertNull(MozillaBrowserLogin.codeFromDeepLink("mozilla-vpn://login/failed?code=x"))
        assertNull(MozillaBrowserLogin.codeFromDeepLink("https://evil.example/success?code=x"))
        assertNull(MozillaBrowserLogin.codeFromDeepLink("mozilla-vpn://other/success?code=x"))
    }
}
