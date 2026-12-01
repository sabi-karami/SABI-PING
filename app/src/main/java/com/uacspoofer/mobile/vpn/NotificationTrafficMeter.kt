package com.uacspoofer.mobile.vpn

import java.util.Locale

/** Byte and speed text shared by the notification, the widget and the in-app cards. Base 1024. */
object TrafficFormat {
    private val BYTE_UNITS = arrayOf("B", "KB", "MB", "GB", "TB")
    private val FA_UNITS = arrayOf("بایت", "کیلوبایت", "مگابایت", "گیگابایت", "ترابایت")

    /** Amount and unit index: 1023 B stays bytes, 1024 B is 1 KB. */
    fun scale(bytes: Long): Pair<Double, Int> {
        var amount = bytes.coerceAtLeast(0L).toDouble()
        var unit = 0
        while (unit < BYTE_UNITS.lastIndex && amount >= 1024.0) {
            amount /= 1024.0
            unit++
        }
        return amount to unit
    }

    /** Up to three significant figures: 0.98, 9.8, 98, 980. */
    fun number(amount: Double, unit: Int): String = when {
        unit == 0 || amount >= 100.0 -> String.format(Locale.US, "%.0f", amount)
        amount >= 10.0 -> String.format(Locale.US, "%.1f", amount).removeSuffix(".0")
        else -> String.format(Locale.US, "%.2f", amount).trimEnd('0').removeSuffix(".")
    }

    /** "12.5 MB" with Latin digits. */
    fun bytes(bytes: Long): String {
        val (a, u) = scale(bytes)
        return "${number(a, u)} ${BYTE_UNITS[u]}"
    }

    /** "12.5 MB/s" with Latin digits. */
    fun speed(bytesPerSecond: Long): String {
        val (a, u) = scale(bytesPerSecond)
        return "${number(a, u)} ${BYTE_UNITS[u]}/s"
    }

    /** Persian amount and unit ("۱۲٫۵", "مگابایت"). */
    fun bytesFa(bytes: Long): Pair<String, String> {
        val (a, u) = scale(bytes)
        return faDigits(number(a, u)) to FA_UNITS[u]
    }

    fun faDigits(text: String): String = buildString(text.length) {
        for (c in text) {
            append(
                when (c) {
                    in '0'..'9' -> '۰' + (c - '0')
                    '.' -> '٫'
                    else -> c
                },
            )
        }
    }
}

/**
 * The live line of the VPN notification, built from [TrafficStatsStore] so it always
 * shows the same numbers as the app. Digits are Persian like the rest of the UI; each
 * group is isolated left-to-right so the arrow, number and unit keep their order in RTL.
 */
object NotificationTrafficMeter {
    private const val LRI = "\u2066"
    private const val PDI = "\u2069"

    fun liveLine(t: TrafficStats): String = "${downText(t, true)}   ${upText(t, true)}"

    fun totalsLine(t: TrafficStats): String = "${downText(t, false)}   ${upText(t, false)}"

    fun downText(t: TrafficStats, withSpeed: Boolean): String =
        sideText("\u2193", t.downloadBytes, t.downloadBytesPerSecond, withSpeed)

    fun upText(t: TrafficStats, withSpeed: Boolean): String =
        sideText("\u2191", t.uploadBytes, t.uploadBytesPerSecond, withSpeed)

    private fun sideText(arrow: String, bytes: Long, bytesPerSecond: Long, withSpeed: Boolean): String {
        val total = TrafficFormat.faDigits(TrafficFormat.bytes(bytes))
        val body = if (withSpeed) {
            "$arrow $total | ${TrafficFormat.faDigits(TrafficFormat.speed(bytesPerSecond))}"
        } else {
            "$arrow $total"
        }
        return LRI + body + PDI
    }
}
