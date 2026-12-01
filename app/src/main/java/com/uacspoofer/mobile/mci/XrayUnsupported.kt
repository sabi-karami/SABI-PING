package com.uacspoofer.mobile.mci

import android.content.Context
import java.security.MessageDigest

/**
 * Configs Xray itself refused to build ("failed to build outbound config with tag ...", exit 23).
 * One such config used to take a whole Auto test batch down with it; it is now dropped from the
 * batch, remembered here, skipped by later Auto runs and shown as unsupported in the config list.
 */
object XrayUnsupported {
    private const val PREFS = "xray_unsupported_v1"
    private const val KEY = "uris"
    private const val MAX = 500

    /** "[bad outbound out-auto12]" in a start error → "auto12" (the batch route tag). */
    fun badRouteTag(message: String?): String? =
        Regex("\\[bad outbound ([A-Za-z0-9_.:-]+)]").find(message.orEmpty())?.groupValues?.get(1)?.removePrefix("out-")

    /** Xray's own error line → the outbound tag it could not build. */
    fun tagFromXrayLine(line: String): String? =
        Regex("failed to build outbound config with tag ([A-Za-z0-9_.:-]+)").find(line)?.groupValues?.get(1)

    fun key(uri: String): String {
        val core = uri.trim().substringBefore('#')
        return MessageDigest.getInstance("SHA-256").digest(core.toByteArray()).take(12).joinToString("") { "%02x".format(it) }
    }

    fun all(context: Context): Set<String> =
        runCatching { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(KEY, emptySet())!!.toSet() }.getOrDefault(emptySet())

    fun isUnsupported(context: Context, uri: String): Boolean = uri.isNotBlank() && key(uri) in all(context)

    fun mark(context: Context, uri: String) {
        if (uri.isBlank()) return
        runCatching {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val next = (all(context) + key(uri)).toList().takeLast(MAX).toSet()
            prefs.edit().putStringSet(KEY, next).apply()
        }
    }
}
