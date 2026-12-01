package com.uacspoofer.mobile.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Public
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.uacspoofer.mobile.engine.pow.PowRegions
import com.uacspoofer.mobile.profiles.CountryMetadata
import java.util.Locale

/**
 * «کشور خروجی» row of an engine's settings page. Shows the chosen country with its flag (or
 * Auto, the fastest one) and opens the engine's country page, the same flag list Tor uses.
 * An engine that cannot choose its exit shows why instead of a list ([supported] = false).
 */
@Composable
internal fun ExitCountryRow(
    code: String,
    supported: Boolean,
    onOpen: () -> Unit,
    unsupportedNote: String = "",
    autoLabel: String = "خودکار (سریع‌ترین)",
) {
    val sx = com.uacspoofer.mobile.ui.shell.LocalSx.current
    val clean = code.trim().uppercase(Locale.US)
    val name = if (clean.isEmpty()) autoLabel else PowRegions.name(clean, Locale("fa")).ifBlank { clean }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 60.dp)
            .then(if (supported) Modifier.clickable(onClick = onOpen) else Modifier)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PowIconTile(Icons.Outlined.Public, sx.accent)
        Column(modifier = Modifier.weight(1f)) {
            com.uacspoofer.mobile.ui.shell.SText("کشور خروجی", size = 15.sp, weight = FontWeight.SemiBold, maxLines = 1)
            val sub = if (supported) "اینترنت شما از این کشور خارج می‌شود" else unsupportedNote
            if (sub.isNotBlank()) com.uacspoofer.mobile.ui.shell.SText(sub, size = 12.5.sp, color = sx.textDim, maxLines = 3)
        }
        if (supported) {
            if (clean.isNotEmpty()) CountryFlagIcon(CountryMetadata.resolve(clean, null), size = 22.dp)
            PowPill(homeLatinDigits(name), sx.accent, chevron = true)
        } else {
            PowPill(homeLatinDigits("پشتیبانی نمی‌شود"), sx.textDim)
        }
    }
}
