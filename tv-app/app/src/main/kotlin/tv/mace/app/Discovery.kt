package tv.mace.app

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import java.net.Inet6Address

/** Finds Music Assistant in the home network (`_sendspin-server._tcp`). */
class Discovery(ctx: Context, private val found: (String) -> Unit) {
    private val nsd = ctx.getSystemService(NsdManager::class.java)
    private var active: NsdManager.DiscoveryListener? = null

    fun start() {
        if (active != null) return
        val l = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(type: String) {}
            override fun onDiscoveryStopped(type: String) {}
            override fun onStartDiscoveryFailed(type: String, code: Int) { active = null }
            override fun onStopDiscoveryFailed(type: String, code: Int) {}
            override fun onServiceLost(info: NsdServiceInfo) {}
            override fun onServiceFound(info: NsdServiceInfo) = resolve(info, 3)
        }
        active = l
        nsd.discoverServices("_sendspin-server._tcp", NsdManager.PROTOCOL_DNS_SD, l)
    }

    @Suppress("DEPRECATION")
    private fun resolve(info: NsdServiceInfo, tries: Int) {
        nsd.resolveService(info, object : NsdManager.ResolveListener {
            override fun onResolveFailed(i: NsdServiceInfo, code: Int) { if (tries > 1) resolve(info, tries - 1) }
            override fun onServiceResolved(i: NsdServiceInfo) {
                val host = i.host ?: return
                if (host.isLoopbackAddress || host.isAnyLocalAddress) return
                val path = i.attributes["path"]?.let { String(it) }?.takeIf { it.startsWith("/") } ?: "/sendspin"
                val h = if (host is Inet6Address) "[${host.hostAddress?.substringBefore('%')}]" else host.hostAddress
                found("ws://$h:${i.port}$path")
            }
        })
    }

    fun stop() { active?.let { runCatching { nsd.stopServiceDiscovery(it) } }; active = null }
}
