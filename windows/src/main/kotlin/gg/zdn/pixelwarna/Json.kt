// PixelWarna — Json.kt
// JSON minimal tanpa pustaka: parse ke Map/List/String/Long/Double/Boolean/null dan serialisasi.
// Cukup untuk argumen dari bridge.js (JSON.stringify) dan balasan ke WebView2.
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna

object Json {
    class JsonError(msg: String) : RuntimeException(msg)

    fun parse(text: String): Any? {
        val p = Parser(text)
        val v = p.value(0)
        p.ws()
        if (!p.end()) throw JsonError("JSON: konten ekstra di posisi ${p.i}")
        return v
    }

    @Suppress("UNCHECKED_CAST")
    fun parseObject(text: String): Map<String, Any?> =
        parse(text) as? Map<String, Any?> ?: throw JsonError("JSON: objek diharapkan")

    fun write(v: Any?): String {
        val sb = StringBuilder()
        write(v, sb, 0)
        return sb.toString()
    }

    private const val MAX_DEPTH = 64

    private class Parser(val s: String) {
        var i = 0
        fun end() = i >= s.length
        fun peek(): Char = if (end()) '\u0000' else s[i]
        fun ws() { while (!end() && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r')) i++ }

        fun value(depth: Int): Any? {
            if (depth > MAX_DEPTH) throw JsonError("JSON: terlalu dalam")
            ws()
            if (end()) throw JsonError("JSON: kosong")
            return when (val c = s[i]) {
                '{' -> obj(depth)
                '[' -> arr(depth)
                '"' -> str()
                't' -> lit("true", true)
                'f' -> lit("false", false)
                'n' -> lit("null", null)
                else -> if (c == '-' || c.isDigit()) num() else throw JsonError("JSON: tak terduga '$c' di $i")
            }
        }

        fun lit(word: String, v: Any?): Any? {
            if (s.startsWith(word, i)) { i += word.length; return v }
            throw JsonError("JSON: literal salah di $i")
        }

        fun obj(depth: Int): Map<String, Any?> {
            i++
            val m = LinkedHashMap<String, Any?>()
            ws()
            if (peek() == '}') { i++; return m }
            while (true) {
                ws()
                if (peek() != '"') throw JsonError("JSON: kunci diharapkan di $i")
                val k = str()
                ws()
                if (peek() != ':') throw JsonError("JSON: ':' diharapkan di $i")
                i++
                m[k] = value(depth + 1)
                ws()
                when (peek()) {
                    ',' -> i++
                    '}' -> { i++; return m }
                    else -> throw JsonError("JSON: ',' atau '}' diharapkan di $i")
                }
            }
        }

        fun arr(depth: Int): List<Any?> {
            i++
            val a = ArrayList<Any?>()
            ws()
            if (peek() == ']') { i++; return a }
            while (true) {
                a.add(value(depth + 1))
                ws()
                when (peek()) {
                    ',' -> i++
                    ']' -> { i++; return a }
                    else -> throw JsonError("JSON: ',' atau ']' diharapkan di $i")
                }
            }
        }

        fun str(): String {
            i++ // tanda kutip pembuka
            val sb = StringBuilder()
            while (true) {
                if (end()) throw JsonError("JSON: string tak tertutup")
                val c = s[i++]
                when (c) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        if (end()) throw JsonError("JSON: escape terpotong")
                        when (val e = s[i++]) {
                            '"' -> sb.append('"'); '\\' -> sb.append('\\'); '/' -> sb.append('/')
                            'b' -> sb.append('\b'); 'f' -> sb.append('\u000C'); 'n' -> sb.append('\n')
                            'r' -> sb.append('\r'); 't' -> sb.append('\t')
                            'u' -> {
                                if (i + 4 > s.length) throw JsonError("JSON: \\u terpotong")
                                val code = try { s.substring(i, i + 4).toInt(16) } catch (e: NumberFormatException) { throw JsonError("JSON: \\u salah di $i") }
                                i += 4
                                sb.append(code.toChar())
                            }
                            else -> throw JsonError("JSON: escape tak dikenal '\\$e'")
                        }
                    }
                    else -> sb.append(c)
                }
            }
        }

        fun num(): Any {
            val start = i
            if (peek() == '-') i++
            while (!end() && s[i].isDigit()) i++
            var real = false
            if (peek() == '.') { real = true; i++; while (!end() && s[i].isDigit()) i++ }
            if (peek() == 'e' || peek() == 'E') {
                real = true; i++
                if (peek() == '+' || peek() == '-') i++
                while (!end() && s[i].isDigit()) i++
            }
            val t = s.substring(start, i)
            return if (real) t.toDouble() else (t.toLongOrNull() ?: t.toDouble())
        }
    }

    fun quote(s: String, sb: StringBuilder) {
        sb.append('"')
        for (c in s) when (c) {
            '"' -> sb.append("\\\""); '\\' -> sb.append("\\\\"); '\n' -> sb.append("\\n"); '\r' -> sb.append("\\r")
            '\t' -> sb.append("\\t"); '\b' -> sb.append("\\b"); '\u000C' -> sb.append("\\f")
            else -> if (c < ' ') sb.append(String.format("\\u%04x", c.code)) else sb.append(c)
        }
        sb.append('"')
    }

    @Suppress("UNCHECKED_CAST")
    private fun write(v: Any?, sb: StringBuilder, depth: Int) {
        if (depth > MAX_DEPTH) throw JsonError("JSON: terlalu dalam")
        when (v) {
            null -> sb.append("null")
            is String -> quote(v, sb)
            is Boolean -> sb.append(v.toString())
            is Int, is Long, is Short, is Byte -> sb.append(v.toString())
            is Double -> sb.append(if (v.isFinite()) v.toString() else "null")
            is Float -> sb.append(if (v.isFinite()) v.toString() else "null")
            is Map<*, *> -> {
                sb.append('{'); var first = true
                for ((k, x) in v) { if (!first) sb.append(','); first = false; quote(k.toString(), sb); sb.append(':'); write(x, sb, depth + 1) }
                sb.append('}')
            }
            is Iterable<*> -> { sb.append('['); var first = true; for (x in v) { if (!first) sb.append(','); first = false; write(x, sb, depth + 1) }; sb.append(']') }
            is Array<*> -> write(v.toList(), sb, depth)
            is ByteArray -> write(Base64.encoder.encodeToString(v), sb, depth)
            else -> quote(v.toString(), sb)
        }
    }

    private object Base64 {
        val encoder = java.util.Base64.getEncoder()
    }
}
