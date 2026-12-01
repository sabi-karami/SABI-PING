package com.uacspoofer.mobile.vpn

import org.junit.Assert.assertEquals
import org.junit.Test

class NotificationTrafficMeterTest {
    private fun plain(s: String) = s.replace("\u2066", "").replace("\u2069", "")

    @Test
    fun formatsLikeTheNotificationLineWithPersianDigits() {
        val t = TrafficStats(
            downloadBytes = (372.75 * 1024 * 1024).toLong(),
            uploadBytes = (40.44 * 1024 * 1024).toLong(),
            downloadBytesPerSecond = (11.02 * 1024).toLong(),
            uploadBytesPerSecond = (2.94 * 1024).toLong(),
        )
        assertEquals("\u2193 ۳۷۳ MB | ۱۱ KB/s", plain(NotificationTrafficMeter.downText(t, true)))
        assertEquals("\u2191 ۴۰٫۴ MB | ۲٫۹۴ KB/s", plain(NotificationTrafficMeter.upText(t, true)))
        assertEquals("\u2193 ۳۷۳ MB   \u2191 ۴۰٫۴ MB", plain(NotificationTrafficMeter.totalsLine(t)))
        // Each group is isolated LTR so it keeps its order inside the RTL notification.
        assertEquals('\u2066', NotificationTrafficMeter.downText(t, false).first())
        assertEquals('\u2069', NotificationTrafficMeter.downText(t, false).last())
    }

    @Test
    fun unitsUseBase1024() {
        assertEquals("0 B", TrafficFormat.bytes(0))
        assertEquals("1023 B", TrafficFormat.bytes(1023))
        assertEquals("1 KB", TrafficFormat.bytes(1024))
        assertEquals("1.5 KB", TrafficFormat.bytes(1536))
        assertEquals("1000 KB", TrafficFormat.bytes(1000L * 1024))
        assertEquals("1 MB", TrafficFormat.bytes(1024L * 1024))
        assertEquals("1.5 GB", TrafficFormat.bytes(1024L * 1024 * 1024 * 3 / 2))
        assertEquals("512 B/s", TrafficFormat.speed(512))
        assertEquals("2 MB/s", TrafficFormat.speed(2L * 1024 * 1024))
        assertEquals("0 B", TrafficFormat.bytes(-5))
    }

    @Test
    fun persianAmountAndUnit() {
        assertEquals("۵٫۳" to "گیگابایت", TrafficFormat.bytesFa((5.3 * 1024 * 1024 * 1024).toLong()))
        assertEquals("۰" to "بایت", TrafficFormat.bytesFa(0))
        assertEquals("۱۲۰" to "مگابایت", TrafficFormat.bytesFa(120L * 1024 * 1024))
    }
}
