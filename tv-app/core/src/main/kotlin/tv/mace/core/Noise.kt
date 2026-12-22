package tv.mace.core

import org.bouncycastle.math.ec.rfc7748.X25519
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

fun b64url(b: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(b)
fun unb64url(s: String): ByteArray = Base64.getUrlDecoder().decode(s)

/** Static Curve25519 key pair; the public key is the Sendspin `client_id`. */
class Identity(val priv: ByteArray) {
    val pub: ByteArray = ByteArray(32).also { X25519.generatePublicKey(priv, 0, it, 0) }
    val id: String get() = b64url(pub)

    companion object {
        fun generate(rnd: SecureRandom = SecureRandom()) = Identity(ByteArray(32).also { X25519.generatePrivateKey(rnd, it) })
    }
}

object Psk {
    /** Published constant for unpaired sessions (spec: connection.md, "Pre-shared key"). */
    val SENTINEL: ByteArray = sha256("sendspin-sentinel-psk-v1".toByteArray())
    fun id(psk: ByteArray): String = b64url(sha256("sendspin-psk-id-v1".toByteArray() + psk))
}

internal fun sha256(b: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(b)

/** AES-256-GCM with the Noise nonce layout (4 zero bytes, 64-bit big-endian counter). */
class CipherState(key: ByteArray) {
    private val spec = SecretKeySpec(key, "AES")
    private val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    private var n = 0L

    private fun run(mode: Int, ad: ByteArray, data: ByteArray): ByteArray {
        val iv = ByteBuffer.allocate(12).putInt(0).putLong(n).array()
        cipher.init(mode, spec, GCMParameterSpec(128, iv))
        if (ad.isNotEmpty()) cipher.updateAAD(ad)
        val out = cipher.doFinal(data)
        n++
        return out
    }

    fun encrypt(data: ByteArray, ad: ByteArray = EMPTY): ByteArray = run(Cipher.ENCRYPT_MODE, ad, data)
    fun decrypt(data: ByteArray, ad: ByteArray = EMPTY): ByteArray = run(Cipher.DECRYPT_MODE, ad, data)

    private companion object { val EMPTY = ByteArray(0) }
}

class NoiseTransport(private val rx: CipherState, private val tx: CipherState, val hash: ByteArray) {
    fun encrypt(plain: ByteArray): ByteArray = tx.encrypt(plain)
    fun decrypt(data: ByteArray): ByteArray = rx.decrypt(data)
}

/** Responder side of `Noise_KKpsk2_25519_AESGCM_SHA256`; the server always initiates. */
class NoiseResponder(
    private val me: Identity,
    private val serverPub: ByteArray,
    prologue: ByteArray,
    private val ephemeral: Identity = Identity.generate(),
) {
    private var h: ByteArray
    private var ck: ByteArray
    private lateinit var cipher: CipherState
    private var re = ByteArray(32)

    init {
        val name = PROTOCOL.toByteArray()
        h = if (name.size <= 32) name.copyOf(32) else sha256(name)
        ck = h
        mixHash(prologue)
        mixHash(serverPub)
        mixHash(me.pub)
    }

    private fun mixHash(d: ByteArray) { h = sha256(h + d) }

    private fun hkdf(ikm: ByteArray, n: Int): List<ByteArray> {
        val temp = hmac(ck, ikm)
        val out = ArrayList<ByteArray>(n)
        var prev = ByteArray(0)
        for (i in 1..n) { prev = hmac(temp, prev + i.toByte()); out += prev }
        return out
    }

    private fun mixKey(ikm: ByteArray) {
        val (c, k) = hkdf(ikm, 2)
        ck = c
        cipher = CipherState(k)
    }

    private fun dh(priv: ByteArray, pub: ByteArray): ByteArray = ByteArray(32).also {
        require(X25519.calculateAgreement(priv, 0, pub, 0, it, 0)) { "low-order public key" }
    }

    /** `-> e, es, ss`: returns the payload (psk_id, psk_category), readable before the PSK is known. */
    fun readMessage1(msg: ByteArray): ByteArray {
        require(msg.size >= 48) { "Noise message 1 too short" }
        re = msg.copyOf(32)
        mixHash(re); mixKey(re)
        mixKey(dh(me.priv, re))
        mixKey(dh(me.priv, serverPub))
        val ct = msg.copyOfRange(32, msg.size)
        val plain = cipher.decrypt(ct, h)
        mixHash(ct)
        return plain
    }

    /** `<- e, ee, se, psk` */
    fun writeMessage2(psk: ByteArray, payload: ByteArray): Pair<ByteArray, NoiseTransport> {
        mixHash(ephemeral.pub); mixKey(ephemeral.pub)
        mixKey(dh(ephemeral.priv, re))
        mixKey(dh(ephemeral.priv, serverPub))
        val (c, t, k) = hkdf(psk, 3)
        ck = c
        mixHash(t)
        cipher = CipherState(k)
        val ct = cipher.encrypt(payload, h)
        mixHash(ct)
        val (k1, k2) = hkdf(ByteArray(0), 2)
        return (ephemeral.pub + ct) to NoiseTransport(rx = CipherState(k1), tx = CipherState(k2), hash = h)
    }

    companion object {
        const val SUITE = "25519_AESGCM_SHA256"
        private const val PROTOCOL = "Noise_KKpsk2_$SUITE"
        private fun hmac(key: ByteArray, d: ByteArray): ByteArray =
            Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(d) }
    }
}
