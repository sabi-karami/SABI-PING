package com.uacspoofer.mobile.profiles

import com.uacspoofer.mobile.ui.shell.subscriptionExpiryFa
import java.util.Calendar
import java.util.TimeZone
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SubscriptionExpiryDayTest {
    private fun sub(info: SubscriptionRemarkInfo?) = Subscription("s", "https://x/sub", "s", emptyList(), null, 0L, remarkInfo = info)

    @Test fun oneDayRemarkIsNotExpiredToday() {
        val now = System.currentTimeMillis()
        val info = SubscriptionRemarkInfo.parse(listOf("⏳ 1D", "🇩🇪 DE-1D"), now)
        val text = subscriptionExpiryFa(sub(info), now)
        if (text != null) assertNotEquals("منقضی شده", text.first)
    }

    @Test fun todaysDateIsValidUntilTheDayEnds() {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
        val y = cal.get(Calendar.YEAR); val m = cal.get(Calendar.MONTH) + 1; val d = cal.get(Calendar.DAY_OF_MONTH)
        val info = SubscriptionRemarkInfo.parse(listOf("Expire: %04d-%02d-%02d".format(y, m, d)))!!
        assertTrue(info.expire!! * 1000L > System.currentTimeMillis())
        assertNotEquals("منقضی شده", subscriptionExpiryFa(sub(info))!!.first)
    }
}
