package com.uacspoofer.mobile.profiles

import com.uacspoofer.mobile.ui.shell.subscriptionExpiryFa
import com.uacspoofer.mobile.ui.shell.subscriptionUsageFa
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SubscriptionDisplayTest {
    private val gb = 1024L * 1024 * 1024
    private val now = 1_800_000_000_000L
    private fun sub(info: SubscriptionUserInfo?, remark: SubscriptionRemarkInfo? = null) =
        Subscription("s", "u", "n", emptyList(), info, 0L, remarkInfo = remark)

    @Test fun barShowsUsedShareNotRemaining() {
        val s = sub(SubscriptionUserInfo(upload = gb / 10, download = 0L, total = 54 * gb / 10, expire = null))
        assertEquals(0.0185f, s.usedFraction!!, 0.001f)
        assertEquals("۱۰۲ مگابایت مصرف از ۵٫۴ گیگابایت · ۵٫۳ گیگابایت باقی‌مانده", subscriptionUsageFa(s))
    }

    @Test fun noExpiryHidesTheLine() {
        assertNull(subscriptionExpiryFa(sub(SubscriptionUserInfo(null, null, null, 0L)), now))
        assertNull(subscriptionExpiryFa(sub(SubscriptionUserInfo(null, null, null, null)), now))
        assertNull(subscriptionExpiryFa(sub(null, SubscriptionRemarkInfo(expire = 0L)), now))
    }

    @Test fun underADayReadsInHoursNotZeroDays() {
        val s = sub(SubscriptionUserInfo(null, null, null, now / 1000 + 23 * 3600 + 60))
        assertEquals("۲۳ ساعت تا انقضا", subscriptionExpiryFa(s, now)!!.first)
        val d = sub(SubscriptionUserInfo(null, null, null, now / 1000 + 12 * 86_400 + 60))
        assertEquals("۱۲ روز تا انقضا" to false, subscriptionExpiryFa(d, now))
        val gone = sub(SubscriptionUserInfo(null, null, null, now / 1000 - 5))
        assertEquals("منقضی شده", subscriptionExpiryFa(gone, now)!!.first)
    }

    @Test fun zeroDaysInAConfigNameIsNoExpiry() {
        val info = SubscriptionRemarkInfo.parse(listOf("⏳ 0 روز"), now)
        assertNull(info?.expire)
    }
}
