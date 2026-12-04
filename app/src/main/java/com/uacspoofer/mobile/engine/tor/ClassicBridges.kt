package com.uacspoofer.mobile.engine.tor

/**
 * Tor bridges that are not WebTunnel: obfs4, Snowflake, meek_lite (and the old obfs3 /
 * scramblesuit). They are run by lyrebird (liblyrebird.so, built in CI from the Tor
 * Project's source), the same pluggable transport Tor Browser ships.
 *
 * Lines are kept without the leading "Bridge " and with the transport name lower-cased.
 */
internal object ClassicBridges {
    val TRANSPORTS = setOf("obfs4", "snowflake", "meek_lite", "obfs3", "scramblesuit")

    fun parseLine(raw: String): String? {
        val line = raw.trim().removePrefix("Bridge ").removePrefix("bridge ").trim()
        if (line.isEmpty() || line.startsWith("#")) return null
        val parts = line.split(Regex("\\s+"))
        if (parts.size < 2) return null
        val transport = parts[0].lowercase()
        if (transport !in TRANSPORTS) return null
        val endpoint = parts[1]
        val port = endpoint.substringAfterLast(':', "").toIntOrNull() ?: return null
        val host = endpoint.substringBeforeLast(':', "").trim('[', ']')
        if (host.isBlank() || port !in 1..65_535) return null
        if (transport == "obfs4" && parts.none { it.startsWith("cert=") }) return null
        if (transport == "meek_lite" && parts.none { it.startsWith("url=") }) return null
        return (listOf(transport) + parts.drop(1)).joinToString(" ")
    }

    fun parseAll(raw: String): List<String> =
        raw.lineSequence().mapNotNull(::parseLine).distinctBy { it.lowercase() }.toList()

    fun transportOf(line: String): String = line.substringBefore(' ').lowercase()

    /** Short label for logs and the status line, e.g. "obfs4 ×3 · snowflake ×2". */
    fun summary(lines: List<String>): String =
        lines.groupingBy(::transportOf).eachCount().entries.joinToString(" · ") { "${it.key} ×${it.value}" }

    /** torrc lines: one ClientTransportPlugin per lyrebird family (as Tor Browser does), then the bridges. */
    fun torrcLines(lines: List<String>, lyrebirdPath: String): List<String> {
        require(lyrebirdPath.isNotBlank() && lyrebirdPath.none(Char::isWhitespace)) {
            "lyrebird path cannot contain spaces: $lyrebirdPath"
        }
        val transports = lines.map(::transportOf).toSet()
        return buildList {
            if ((transports - "snowflake").isNotEmpty()) {
                add("ClientTransportPlugin meek_lite,obfs2,obfs3,obfs4,scramblesuit exec $lyrebirdPath")
            }
            if ("snowflake" in transports) {
                add("ClientTransportPlugin snowflake exec $lyrebirdPath")
            }
            lines.forEach { add("Bridge $it") }
        }
    }

    /** Tor Browser's built-in Snowflake bridges (pt_config.json of the Tor Expert Bundle). */
    val SNOWFLAKE_DEFAULTS: List<String> = listOf(
        "snowflake 192.0.2.3:80 2B280B23E1107BB62ABFC40DDCC8824814F80A72 fingerprint=2B280B23E1107BB62ABFC40DDCC8824814F80A72 url=https://1098762253.rsc.cdn77.org/ fronts=app.datapacket.com,www.datapacket.com ice=stun:stun.epygi.com:3478,stun:stun.uls.co.za:3478,stun:stun.voipgate.com:3478,stun:stun.mixvoip.com:3478,stun:stun.telnyx.com:3478,stun:stun.hot-chilli.net:3478,stun:stun.fitauto.ru:3478,stun:stun.m-online.net:3478 utls-imitate=hellorandomizedalpn",
        "snowflake 192.0.2.4:80 8838024498816A039FCBBAB14E6F40A0843051FA fingerprint=8838024498816A039FCBBAB14E6F40A0843051FA url=https://1098762253.rsc.cdn77.org/ fronts=app.datapacket.com,www.datapacket.com ice=stun:stun.epygi.com:3478,stun:stun.uls.co.za:3478,stun:stun.voipgate.com:3478,stun:stun.mixvoip.com:3478,stun:stun.telnyx.com:3478,stun:stun.hot-chilli.net:3478,stun:stun.fitauto.ru:3478,stun:stun.m-online.net:3478 utls-imitate=hellorandomizedalpn",
    )

    /** Tor Browser's built-in obfs4 bridges (pt_config.json of the Tor Expert Bundle). */
    val OBFS4_DEFAULTS: List<String> = listOf(
        "obfs4 37.218.245.14:38224 D9A82D2F9C2F65A18407B1D2B764F130847F8B5D cert=bjRaMrr1BRiAW8IE9U5z27fQaYgOhX1UCmOpg2pFpoMvo6ZgQMzLsaTzzQNTlm7hNcb+Sg iat-mode=0",
        "obfs4 209.148.46.65:443 74FAD13168806246602538555B5521A0383A1875 cert=ssH+9rP8dG2NLDN2XuFw63hIO/9MNNinLmxQDpVa+7kTOa9/m+tGWT1SmSYpQ9uTBGa6Hw iat-mode=0",
        "obfs4 146.57.248.225:22 10A6CD36A537FCE513A322361547444B393989F0 cert=K1gDtDAIcUfeLqbstggjIw2rtgIKqdIhUlHp82XRqNSq/mtAjp1BIC9vHKJ2FAEpGssTPw iat-mode=0",
        "obfs4 45.145.95.6:27015 C5B7CD6946FF10C5B3E89691A7D3F2C122D2117C cert=TD7PbUO0/0k6xYHMPW3vJxICfkMZNdkRrb63Zhl5j9dW3iRGiCx0A7mPhe5T2EDzQ35+Zw iat-mode=0",
        "obfs4 51.222.13.177:80 5EDAC3B810E12B01F6FD8050D2FD3E277B289A08 cert=2uplIpLQ0q9+0qMFrK5pkaYRDOe460LL9WHBvatgkuRr/SL31wBOEupaMMJ6koRE6Ld0ew iat-mode=0",
        "obfs4 212.83.43.95:443 BFE712113A72899AD685764B211FACD30FF52C31 cert=ayq0XzCwhpdysn5o0EyDUbmSOx3X/oTEbzDMvczHOdBJKlvIdHHLJGkZARtT4dcBFArPPg iat-mode=1",
        "obfs4 212.83.43.74:443 39562501228A4D5E27FCA4C0C81A01EE23AE3EE4 cert=PBwr+S8JTVZo6MPdHnkTwXJPILWADLqfMGoVvhZClMq/Urndyd42BwX9YFJHZnBB3H0XCw iat-mode=1",
    )
}
