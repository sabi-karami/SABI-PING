package com.uacspoofer.mobile.engine.wireguard

import java.io.IOException
import java.net.URLDecoder
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class WindscribeTest {
    private val tunnel = WgConfigParser.parseIni(
        """
        [Interface]
        PrivateKey = yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=
        Address = 100.64.0.2/32
        DNS = 10.255.255.1
        [Peer]
        PublicKey = xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=
        AllowedIPs = 0.0.0.0/0
        Endpoint = 1.2.3.4:443
        """.trimIndent(),
        WgSource.WINDSCRIBE,
    )

    private fun form(s: String): Map<String, String> =
        s.split('&').filter { it.isNotEmpty() }.associate {
            URLDecoder.decode(it.substringBefore('='), "UTF-8") to URLDecoder.decode(it.substringAfter('='), "UTF-8")
        }

    // ── junk packets ───────────────────────────────────────────────────────────────────────

    @Test fun junkIsOffByDefault() {
        assertFalse(WsSettings().protocolTweaks)
        assertNull(WsSettings().junk)
    }

    @Test fun iranPresetSendsJunkWhenTurnedOn() {
        val junk = WsSettings(protocolTweaks = true).junk
        assertNotNull(junk)
        val json = JSONObject(WgXrayConfig.build(tunnel, WgXrayConfig.Options(socksPort = 1080, junk = junk)))
        val outs = json.getJSONArray("outbounds")
        val wg = (0 until outs.length()).map { outs.getJSONObject(it) }.first { it.getString("protocol") == "wireguard" }
        assertEquals("wg-junk", wg.getJSONObject("streamSettings").getJSONObject("sockopt").getString("dialerProxy"))
    }

    @Test fun tweaksOffIsPlainWireGuard() {
        assertNull(WsSettings(protocolTweaks = true, preset = WsPreset.NONE).junk)
        assertTrue("wg-junk" !in WgXrayConfig.build(tunnel, WgXrayConfig.Options(socksPort = 1080)))
    }

    // ── request building ───────────────────────────────────────────────────────────────────

    @Test fun clientAuthHashIsMd5OfSecretAndTime() {
        // md5("952b4412f002315aa50751032fcaab03" + "1700000000")
        val expected = java.security.MessageDigest.getInstance("MD5").digest("952b4412f002315aa50751032fcaab031700000000".toByteArray())
            .joinToString("") { "%02x".format(it) }
        assertEquals(expected, WsApi.clientAuthHash("1700000000"))
        assertEquals(32, expected.length)
    }

    @Test fun loginIsAFormPostToApiSession() {
        val h = WsApi.toHttp(WsApi.login("alice ", "p&ss=word", "", "", ""), WsApi.PRIMARY, 1_700_000_000)
        assertEquals("POST", h.method)
        assertEquals("https://api.windscribe.com/Session", h.url)
        assertNull(h.hostHeader)
        assertNull(h.bearer)
        val f = form(h.body!!)
        assertEquals("alice", f["username"])
        assertEquals("p&ss=word", f["password"])
        assertEquals("4", f["session_type_id"])
        assertEquals("android", f["platform"])
        assertEquals("1700000000", f["time"])
        assertEquals(WsApi.clientAuthHash("1700000000"), f["client_auth_hash"])
        assertFalse("empty 2fa code is not sent", f.containsKey("2fa_code"))
        assertFalse(f.containsKey("secure_token"))
    }

    @Test fun loginWithTokenSignsIt() {
        val f = form(WsApi.toHttp(WsApi.login("a", "b", "123456", "tok", "AB12"), WsApi.PRIMARY, 1).body!!)
        assertEquals("123456", f["2fa_code"])
        assertEquals("tok", f["secure_token"])
        assertEquals(WsApi.secureTokenSig("tok"), f["secure_token_sig"])
        assertEquals(64, f["secure_token_sig"]!!.length)
        assertEquals("AB12", f["captcha_solution"])
    }

    @Test fun requestsNeverPrintSecrets() {
        val r = WsApi.login("alice", "hunter2", "", "", "")
        assertFalse("hunter2" in r.toString())
        val h = WsApi.toHttp(WsApi.session("TOKEN123"), WsApi.PRIMARY, 1)
        assertFalse("TOKEN123" in h.toString())
        assertFalse("TOKEN123" in Windscribe.Account("TOKEN123", "u", "d").toString())
    }

    @Test fun sessionIsAGetWithBearer() {
        val h = WsApi.toHttp(WsApi.session("T"), WsApi.BACKUP, 5)
        assertEquals("GET", h.method)
        assertTrue(h.url.startsWith("https://api.totallyacdn.com/Session?"))
        assertEquals("T", h.bearer)
        assertNull(h.body)
        assertEquals("android", form(h.url.substringAfter('?'))["platform"])
    }

    @Test fun serverListGoesToAssetsUnsigned() {
        val h = WsApi.toHttp(WsApi.serverList(false, ""), WsApi.PRIMARY, 5)
        assertEquals("https://assets.windscribe.com/serverlist/mob-v2/0/0", h.url)
        assertEquals("https://assets.windscribe.com/serverlist/mob-v2/1/abc", WsApi.toHttp(WsApi.serverList(true, "abc"), WsApi.PRIMARY, 5).url)
    }

    @Test fun frontedRouteKeepsRealHostInHostHeader() {
        val r = WsApi.FRONTED.first()
        val h = WsApi.toHttp(WsApi.session("T"), r, 5)
        assertTrue(h.url.startsWith("https://www.esquire.com/Session?"))
        assertEquals("api.pizdets.ca", h.hostHeader)
        assertEquals("assets.pizdets.ca", WsApi.toHttp(WsApi.serverList(false, "0"), r, 5).hostHeader)
    }

    @Test fun wgInitAndConnectBodies() {
        val init = form(WsApi.toHttp(WsApi.wgInit("T", "PUB", "dev", force = false), WsApi.PRIMARY, 1).body!!)
        assertEquals("PUB", init["wg_pubkey"]); assertEquals("dev", init["device_id"]); assertFalse(init.containsKey("force_init"))
        val forced = form(WsApi.toHttp(WsApi.wgInit("T", "PUB", "dev", force = true), WsApi.PRIMARY, 1).body!!)
        assertEquals("1", forced["force_init"])
        val c = WsApi.toHttp(WsApi.wgConnect("T", "PUB", "us-central-153.whiskergalaxy.com", "dev"), WsApi.PRIMARY, 1)
        assertEquals("https://api.windscribe.com/WgConfigs/connect", c.url)
        assertEquals("us-central-153.whiskergalaxy.com", form(c.body!!)["hostname"])
        assertEquals("T", c.bearer)
    }

    // ── response parsing ───────────────────────────────────────────────────────────────────

    @Test fun answersAndBrokenRoutes() {
        val err = WsApi.parseAnswer(403, """{"errorCode":1340,"errorMessage":"2FA required"}""")
        assertEquals(WsApi.Answer.Error(1340, "2FA required"), err)
        assertTrue(WsApi.parseAnswer(200, """{"data":{"x":1}}""") is WsApi.Answer.Data)
        assertNull(WsApi.parseAnswer(200, "<html>blocked</html>"))
        assertNull(WsApi.parseAnswer(502, """{"data":{}}"""))
        assertNull(WsApi.parseAnswer(200, """{"foo":1}"""))
    }

    @Test fun parsesSession() {
        val s = WsApi.parseSession(
            JSONObject(
                """{"session_auth_hash":"123-4-abc","username":"alice","traffic_used":"1073741824",
                "traffic_max":10737418240,"is_premium":0,"status":1,"loc_hash":"h1"}""",
            ),
        )
        assertEquals("123-4-abc", s.authHash)
        assertEquals(1_073_741_824L, s.trafficUsed)
        assertEquals(10_737_418_240L, s.trafficMax)
        assertFalse(s.premium)
        assertEquals(1, s.status)
        assertEquals("1 GB از 10 GB مصرف شده · 9 GB مانده", WsApi.usageText(s.trafficUsed, s.trafficMax))
        assertEquals("مصرف: 2.5 GB · حجم نامحدود", WsApi.usageText(2_684_354_560L, -1))
    }

    /** Shapes as api.windscribe.com returns them (live error bodies captured 2026-11-28). */
    @Test fun realisticApiBodies() {
        val validation = """
            {
                "errorCode": 502,
                "errorMessage": "2 arguments had validation errors",
                "errorDescription": "Argument did not validate",
                "logStatus": null,
                "validationFailuresArray": {"0": {"username": {"lengthMin": {"validationValue": 3}}}}
            }
        """.trimIndent()
        val e = WsApi.parseAnswer(200, validation) as WsApi.Answer.Error
        assertEquals(502, e.code)
        assertTrue(WsApi.errorFa(e.code, e.message).contains("نام کاربری"))
        val invalid = WsApi.parseAnswer(200, """{"errorCode":701,"errorMessage":"Session is invalid","errorDescription":"Submitted session is invalid. Please re-log in","logStatus":null}""")
        assertEquals(WsApi.Answer.Error(701, "Session is invalid"), invalid)
        val limited = WsApi.parseAnswer(429, """{"errorCode":707,"errorMessage":"Rate limited, please wait before trying to do this again.","errorDescription":"Rate limited","logStatus":null}""")
        assertEquals(707, (limited as WsApi.Answer.Error).code)
        val noHash = WsApi.parseAnswer(200, """{"errorCode":500,"errorMessage":"Missing client authentication values.","errorDescription":"Invalid auth hash","logStatus":null}""")
        assertEquals(500, (noHash as WsApi.Answer.Error).code)
        val myIp = WsApi.parseAnswer(200, """{"data":{"user_ip":"52.26.208.45"}}""") as WsApi.Answer.Data
        assertEquals("52.26.208.45", (myIp.data as JSONObject).getString("user_ip"))
        // Session as UserLoginResponse/UserSessionResponse describe it (official Android app models).
        val session = WsApi.parseAnswer(
            200,
            """{"data":{"session_auth_hash":"8691324-3-1557279584-b290955ebe8829dd53fd-87585079e936dcb525f6",
            "username":"alice","user_id":"8691324","traffic_used":524288000,"traffic_max":10737418240,"status":1,
            "email":null,"email_status":0,"billing_plan_id":-9,"is_premium":0,"reg_date":1557279584,
            "loc_rev":"1","loc_hash":"f0a0fbf63e43f725bae33eaa2247431fe9681f60","alc":[],"sip":{"count":0}}}""",
        ) as WsApi.Answer.Data
        val s = WsApi.parseSession(session.data as JSONObject)
        assertEquals("8691324-3-1557279584-b290955ebe8829dd53fd-87585079e936dcb525f6", s.authHash)
        assertEquals(524_288_000L, s.trafficUsed)
        assertEquals("f0a0fbf63e43f725bae33eaa2247431fe9681f60", s.locHash)
        assertEquals("0.5 GB از 10 GB مصرف شده · 9.5 GB مانده", WsApi.usageText(s.trafficUsed, s.trafficMax))
    }

    @Test fun parsesAuthTokenCaptcha() {
        val plain = WsApi.parseAuthToken(JSONObject("""{"token":"t1"}"""))
        assertEquals("t1", plain.token); assertNull(plain.asciiCaptcha); assertFalse(plain.puzzleCaptcha)
        val ascii = WsApi.parseAuthToken(JSONObject("""{"token":"t2","captcha":{"ascii_art":"##\n##"}}"""))
        assertEquals("##\n##", ascii.asciiCaptcha)
        val puzzle = WsApi.parseAuthToken(JSONObject("""{"token":"t3","captcha":{"background":"b","slider":"s","top":4}}"""))
        assertTrue(puzzle.puzzleCaptcha)
    }

    private val serverList = """
        {"data":[
          {"id":65,"name":"US Central","country_code":"US","status":1,"premium_only":0,"groups":[
            {"id":86,"city":"Dallas","nick":"Ranch","pro":1,"wg_pubkey":"pASG4FD9LwOfJukT/wYbUF10gD6v8DVuv5hrNbiOnHQ=",
             "nodes":[{"ip":"1.1.1.1","ip2":"1.1.1.2","ip3":"1.1.1.3","hostname":"p.whiskergalaxy.com","health":5}]},
            {"id":87,"city":"Atlanta","nick":"Mountain","pro":0,"wg_pubkey":"xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=",
             "nodes":[{"ip":"2.2.2.1","ip2":"2.2.2.2","ip3":"2.2.2.3","hostname":"a1.whiskergalaxy.com","health":40},
                      {"ip":"3.3.3.1","ip2":"3.3.3.2","ip3":"3.3.3.3","hostname":"a2.whiskergalaxy.com","health":7}]},
            {"id":88,"city":"Empty","nick":"","pro":0,"wg_pubkey":"xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=","nodes":[]}
          ]},
          {"id":12,"name":"Japan","country_code":"JP","status":1,"premium_only":1,"groups":[
            {"id":90,"city":"Tokyo","nick":"Sushi","pro":1,"wg_pubkey":"xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=",
             "nodes":[{"ip3":"9.9.9.9","hostname":"t.whiskergalaxy.com","health":1}]}]}
        ],"info":{"revision":1}}
    """.trimIndent()

    @Test fun freeAccountsGetOnlyFreeLocations() {
        val free = WsApi.parseServerList(serverList, premium = false)
        assertEquals(listOf(87), free.map { it.datacenterId })
        val atl = free.single()
        assertEquals("US", atl.countryCode)
        assertEquals("Atlanta Mountain", atl.label)
        assertEquals("a2.whiskergalaxy.com", atl.best!!.hostname) // least loaded
        assertEquals(setOf(86, 87, 90), WsApi.parseServerList(serverList, premium = true).map { it.datacenterId }.toSet())
    }

    /** The real free server list (assets.windscribe.com/serverlist/mob-v2/0/0, fetched 2026-11-28). */
    @Test fun realServerListGivesFreeWireGuardLocations() {
        val body = javaClass.classLoader!!.getResourceAsStream("windscribe-serverlist-mob-v2-free.json")!!.bufferedReader().readText()
        val free = WsApi.parseServerList(body, premium = false)
        assertTrue("free locations: ${free.size}", free.size >= 10)
        assertTrue(free.all { WgKeys.isKey(it.wgPublicKey) && it.nodes.isNotEmpty() && it.countryCode.length == 2 })
        assertTrue(free.any { it.countryCode == "US" } && free.any { it.countryCode == "CA" })
        assertTrue("premium-only countries must be filtered", free.none { it.countryCode == "JP" })
        val all = WsApi.parseServerList(body, premium = true)
        assertTrue(all.size >= free.size)
    }

    @Test fun badServerListThrows() {
        try { WsApi.parseServerList("<html>", false); fail() } catch (_: IOException) {}
    }

    @Test fun parsesWgInitAndConnect() {
        val init = WsApi.parseWgInit(
            JSONObject(
                """{"config":{"PresharedKey":"yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=","AllowedIPs":"0.0.0.0/0",
                "AllowedIPsV6":"::/0","HashedCIDR":["100.64.0.0/10"],"HashedCIDRv6":[]}}""",
            ),
        )
        assertEquals(listOf("100.64.0.0/10"), init.hashedCidr)
        val conn = WsApi.parseWgConnect(JSONObject("""{"config":{"Address":"100.70.1.2/32","DNS":"10.255.255.2"}}"""))
        assertEquals(WsApi.WgConnect("100.70.1.2/32", "10.255.255.2"), conn)
        try { WsApi.parseWgInit(JSONObject("""{"config":{"PresharedKey":"short"}}""")); fail() } catch (_: IOException) {}
    }

    @Test fun derivedAddressStaysInsideTheCidr() {
        val pub = "xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg="
        val a = WsApi.deriveAddress(pub, "100.64.0.0/10")
        assertTrue(a.endsWith("/32"))
        val o = a.removeSuffix("/32").split('.').map { it.toInt() }
        assertEquals(100, o[0]); assertTrue(o[1] in 64..127)
        assertEquals(a, WsApi.deriveAddress(pub, "100.64.0.0/10")) // deterministic
        // /24: only the last octet comes from the hash.
        assertTrue(WsApi.deriveAddress(pub, "10.20.30.0/24").startsWith("10.20.30."))
    }

    @Test fun buildsATunnelForTheWireGuardEngine() {
        val loc = WsApi.parseServerList(serverList, false).single()
        val keys = WgKeys.generate()
        val init = WsApi.WgInit("yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=", "0.0.0.0/0", listOf("100.64.0.0/10"))
        val t = WsApi.buildTunnel(loc, keys.privateKey, init, WsApi.deriveAddress(keys.publicKey, "100.64.0.0/10"), WsApi.DEFAULT_DNS, 1L)
        assertEquals("wsapi-87", t.id)
        assertEquals(WgSource.WINDSCRIBE, t.source)
        assertEquals("3.3.3.3:443", t.primary.endpoint)
        assertEquals(loc.wgPublicKey, t.primary.publicKey)
        assertEquals(init.presharedKey, t.primary.presharedKey)
        assertEquals(listOf("10.255.255.1"), t.dns)
        assertEquals("a2.whiskergalaxy.com", t.server)
        assertTrue(init.presharedKey in WgXrayConfig.build(t, WgXrayConfig.Options(socksPort = 1080)))
    }

    @Test fun dohTxtGivesTheDynamicDomain() {
        assertEquals("deepstateplatypus.com", WsApi.parseDoh("""{"Status":0,"Answer":[{"type":16,"data":"\"deepstateplatypus.com\""}]}"""))
        assertEquals("deepstateplatypus.com", WsApi.parseDoh("""{"Answer":[{"data":"deepstateplatypus.com"}]}"""))
        assertNull(WsApi.parseDoh("""{"Answer":[{"data":"not a domain; rm -rf"}]}"""))
        assertNull(WsApi.parseDoh("garbage"))
    }

    @Test fun persianErrors() {
        assertTrue(WsApi.errorFa(1340, "").contains("دومرحله"))
        assertTrue(WsApi.errorFa(0, "Could not log in with provided credentials").contains("رمز"))
        assertTrue(WsApi.errorFa(707, "").contains("محدود"))
    }

    // ── failover ───────────────────────────────────────────────────────────────────────────

    private class FakeNet(val answer: (WsApi.Http) -> Pair<Int, String>) : WsClient.Transport {
        val seen = mutableListOf<String>()
        override fun send(http: WsApi.Http, accept: String?): Pair<Int, String> {
            seen += (http.hostHeader ?: http.url.substringAfter("://").substringBefore('/'))
            return answer(http)
        }
    }

    @Test fun primaryAnswersFirst() {
        val net = FakeNet { 200 to """{"data":{"ok":1}}""" }
        assertTrue(WsClient(net, clock = { 1 }).call(WsApi.session("T")) is WsApi.Answer.Data)
        assertEquals(listOf("api.windscribe.com"), net.seen)
    }

    @Test fun blockedPrimaryFallsBackToBackupThenDoh() {
        var saved: String? = null
        val net = FakeNet { h ->
            when {
                "api.windscribe.com" in h.url -> throw IOException("reset")
                "totallyacdn" in h.url -> 200 to "<html>filtered</html>"
                "dns-query" in h.url -> 200 to """{"Answer":[{"data":"\"dyn.example.com\""}]}"""
                "api.dyn.example.com" in h.url -> 200 to """{"errorCode":701,"errorMessage":"Session is invalid"}"""
                else -> throw IOException("no")
            }
        }
        val a = WsClient(net, clock = { 1 }, onWorking = { saved = it }).call(WsApi.session("T"))
        assertEquals(WsApi.Answer.Error(701, "Session is invalid"), a)
        assertEquals(listOf("api.windscribe.com", "api.totallyacdn.com", "1.1.1.1", "api.dyn.example.com"), net.seen)
        assertEquals("dyn:dyn.example.com", saved)
    }

    @Test fun frontingIsTheLastResortAndAllFailingIsReported() {
        val net = FakeNet { throw IOException("timeout") }
        try { WsClient(net, clock = { 1 }).call(WsApi.session("T")); fail() } catch (_: WsUnreachable) {}
        assertEquals(listOf("api.windscribe.com", "api.totallyacdn.com", "1.1.1.1", "dns.google", "api.pizdets.ca", "api.pizdets.ca", "api.pizdets.ca"), net.seen)
    }

    @Test fun rememberedRouteIsTriedFirst() {
        val net = FakeNet { 200 to """{"data":{}}""" }
        WsClient(net, clock = { 1 }, preferred = "backup").call(WsApi.session("T"))
        assertEquals(listOf("api.totallyacdn.com"), net.seen)
        val net2 = FakeNet { 200 to """{"data":{}}""" }
        WsClient(net2, clock = { 1 }, preferred = "dyn:saved.example.net").call(WsApi.session("T"))
        assertEquals(listOf("api.saved.example.net"), net2.seen)
    }

    @Test fun textCaptchaIsDecodedFromBase64() {
        val art = "  _  \n | | \n |_| \n"
        val b64 = java.util.Base64.getEncoder().encodeToString(art.toByteArray())
        val t = WsApi.parseAuthToken(JSONObject().put("token", "tok").put("captcha", JSONObject().put("ascii_art", b64)))
        assertEquals(art, t.asciiCaptcha)
        assertEquals("##\n##", WsApi.decodeCaptchaArt("##\n##"))
    }

    @Test fun signInRequestShapesMatchWsnet() {
        val tok = WsApi.toHttp(WsApi.authToken(" user "), WsApi.PRIMARY, 1700000000L)
        assertEquals("https://api.windscribe.com/AuthToken/login", tok.url)
        assertEquals("POST", tok.method)
        val tp = tok.body!!.split('&').associate { it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8") }
        assertEquals("user", tp["username"]); assertEquals("ascii", tp["captcha_type"])
        assertEquals("android", tp["platform"]); assertEquals("1700000000", tp["time"])
        assertEquals(WsApi.clientAuthHash("1700000000"), tp["client_auth_hash"])
        val login = WsApi.toHttp(WsApi.login("user", "p@ss&=", "", "tok", "ABCD"), WsApi.PRIMARY, 1700000000L)
        assertEquals("https://api.windscribe.com/Session", login.url)
        val lp = login.body!!.split('&').associate { it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8") }
        assertEquals("p@ss&=", lp["password"]); assertEquals("4", lp["session_type_id"])
        assertEquals("tok", lp["secure_token"]); assertEquals(WsApi.secureTokenSig("tok"), lp["secure_token_sig"])
        assertEquals("ABCD", lp["captcha_solution"]); assertFalse(lp.containsKey("2fa_code"))
        assertEquals("Windscribe/4.4 (android)", WsApi.USER_AGENT)
    }

    @Test fun everyAttemptIsLoggedWithoutSecrets() {
        val lines = mutableListOf<String>()
        val net = WsClient.Transport { h, _ ->
            if (h.url.contains("windscribe.com")) 429 to """{"errorCode":707,"errorMessage":"Rate limited"}""" else throw IOException("x")
        }
        val a = WsClient(net, clock = { 1 }, onAttempt = { lines += it }).call(WsApi.login("user", "secretpw", "", "", ""))
        assertTrue(a is WsApi.Answer.Error && a.code == 707)
        assertEquals(1, lines.size)
        assertTrue(lines[0].contains("POST Session") && lines[0].contains("HTTP 429") && lines[0].contains("errorCode=707"))
        assertFalse(lines.any { it.contains("secretpw") || it.contains("user") && it.contains("username") })
    }
}
