import { createClient } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'

// GET /api/auth/reset-password - Valida o token de recuperação e inicia a sessão de recovery
export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url)
        const token = searchParams.get('token')
        const supabase = createClient()

        // Se a sessão de recuperação já foi estabelecida anteriormente (ex.: reload da página), mantém válido
        const { data: { user: existingUser } } = await supabase.auth.getUser()
        if (existingUser) {
            return NextResponse.json({ valido: true })
        }

        if (!token) {
            return NextResponse.json({ valido: false })
        }

        // Valida o token do tipo recovery. Se válido, inicia a sessão via cookie
        const { error } = await supabase.auth.verifyOtp({
            token_hash: token,
            type: 'recovery'
        })

        if (error) {
            console.error('[ResetPassword] Erro ao validar token recovery:', error.message)
            return NextResponse.json({ valido: false })
        }

        return NextResponse.json({ valido: true })
    } catch (err) {
        return NextResponse.json({ valido: false, erro: err.message })
    }
}

// POST /api/auth/reset-password - Define a nova senha do usuário
export async function POST(request) {
    try {
        const body = await request.json()
        const { token, novaSenha } = body

        if (!novaSenha || novaSenha.length < 6) {
            return NextResponse.json({ erro: 'A senha deve ter pelo menos 6 caracteres' }, { status: 400 })
        }

        const supabase = createClient()

        // Verifica se já existe sessão válida (criada no GET); só consome o token se ainda não houver sessão
        const { data: { user: existingUser } } = await supabase.auth.getUser()

        if (!existingUser) {
            if (!token) {
                return NextResponse.json({ erro: 'Sessão de recuperação ausente ou expirada. Solicite outro link.' }, { status: 401 })
            }
            const { error: verifyError } = await supabase.auth.verifyOtp({
                token_hash: token,
                type: 'recovery'
            })
            if (verifyError) {
                return NextResponse.json({ erro: 'Link de recuperação expirado ou inválido. Solicite outro.' }, { status: 400 })
            }
        }

        // Atualiza a senha da conta ativa atual
        const { error: updateError } = await supabase.auth.updateUser({
            password: novaSenha
        })

        if (updateError) {
            return NextResponse.json({ erro: updateError.message }, { status: 400 })
        }

        // Faz logout para forçar login com a nova credencial
        await supabase.auth.signOut()

        return NextResponse.json({ success: true })
    } catch (err) {
        return NextResponse.json({ erro: err.message || 'Erro interno no servidor' }, { status: 500 })
    }
}
