package com.uacspoofer.mobile.ui.shell

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Phone
import androidx.compose.material.icons.outlined.Tag
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** SABI PING is made by Saheb Karami: every place the app names its maker reads from here. */
object SabiCreator {
    const val NAME_FA = "صاحب کرمی"
    const val NAME_EN = "Saheb Karami"
    const val GITHUB_URL = "https://github.com/sabi-karami"
    const val WEBSITE_URL = "https://www.sahebkarami.com"
    const val EMAIL = "sahebkarami@gmail.com"
    const val X_URL = "https://x.com/sahebkarami"
    const val TELEGRAM_URL = "https://t.me/sahebkarami"
    const val PHONE = "sahebkarami"
    const val PHONE_DISPLAY = "@sahebkarami"
}

/** A red heart that beats twice, rests, and beats again (lub-dub). */
@Composable
fun BeatingHeart(size: Dp = 16.dp, modifier: Modifier = Modifier) {
    val transition = rememberInfiniteTransition(label = "heart")
    val beat by transition.animateFloat(
        initialValue = 1f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = keyframes {
                durationMillis = 1200
                1f at 0
                1.3f at 150
                1f at 330
                1.2f at 480
                1f at 680
            },
            repeatMode = RepeatMode.Restart,
        ),
        label = "beat",
    )
    Icon(
        Icons.Filled.Favorite,
        contentDescription = "عشق",
        tint = Color(0xFFFF2E4D),
        modifier = modifier.size(size).scale(beat),
    )
}

/** «ساخته شده با ❤ توسط صاحب کرمی» with a beating heart. */
@Composable
fun MadeWithLoveLine(color: Color = LocalSx.current.textDim, size: TextUnit = 13.sp, modifier: Modifier = Modifier) {
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
            SText("ساخته شده با", size = size, color = color, weight = FontWeight.Medium)
            Spacer(Modifier.width(5.dp))
            BeatingHeart((size.value + 4f).dp)
            Spacer(Modifier.width(5.dp))
            SText("توسط ${SabiCreator.NAME_FA}", size = size, color = color, weight = FontWeight.Bold)
        }
    }
}

/** «سازنده»: the maker and every way to reach him. */
@Composable
internal fun CreatorContactsGroup() {
    val context = LocalContext.current
    SGroup("سازنده") {
        Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), horizontalArrangement = Arrangement.Center) {
            MadeWithLoveLine(LocalSx.current.text, 15.sp)
        }
        RowDivider(0.dp)
        SRow(Icons.Outlined.Code, "گیت‌هاب", "github.com/sabi-karami") { creatorOpen(context, SabiCreator.GITHUB_URL) }
        RowDivider()
        SRow(Icons.Outlined.Language, "وب‌سایت", "sahebkarami.com") { creatorOpen(context, SabiCreator.WEBSITE_URL) }
        RowDivider()
        SRow(Icons.Outlined.Email, "ایمیل", SabiCreator.EMAIL) { creatorOpen(context, "mailto:" + SabiCreator.EMAIL) }
        RowDivider()
        SRow(Icons.AutoMirrored.Outlined.Send, "تلگرام", SabiCreator.PHONE_DISPLAY, tint = Color(0xFF2AABEE)) { creatorOpen(context, SabiCreator.TELEGRAM_URL) }
        RowDivider()
        SRow(Icons.Outlined.Tag, "ایکس (توییتر)", "@sahebkarami") { creatorOpen(context, SabiCreator.X_URL) }
        RowDivider()
        SRow(Icons.Outlined.Phone, "تماس تلفنی", SabiCreator.PHONE_DISPLAY, tint = Color(0xFF34D399)) { creatorDial(context) }
    }
}

private fun creatorOpen(context: Context, url: String) {
    runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}

private fun creatorDial(context: Context) {
    runCatching {
        context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + SabiCreator.PHONE)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
