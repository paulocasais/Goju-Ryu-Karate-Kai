import { getAuthContext } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'

const VALID_ACTIONS = new Set(['INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT'])

// GET /api/auditoria - Busca logs de auditoria (Admin apenas; retorna array direto)
export async function GET(request) {
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile || profile.tipo !== 'admin') {
        return NextResponse.json({ erro: 'Apenas administradores podem consultar logs de auditoria' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const tabela = searchParams.get('tabela')
    const acao = searchParams.get('acao')
    const limit = Math.min(parseInt(searchParams.get('limit') || '100'), 500)

    let query = supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)

    if (tabela) query = query.eq('tabela', tabela)
    if (acao) query = query.eq('action', acao)

    const { data, error } = await query

    if (error) {
        console.error('[GET /api/auditoria] Error fetching audit logs:', error)
        return NextResponse.json([], { status: 500 })
    }

    // Retorna array direto (compatível com página de auditoria: Array.isArray(data))
    return NextResponse.json(data || [])
}

// POST /api/auditoria - Registra log manualmente (autenticado; autor derivado da sessão)
export async function POST(request) {
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })

    const body = await request.json()
    const {
        tabela,
        registro_id,
        acao,
        action,
        dados_anteriores,
        dados_novos,
        target,
        descricao,
        description
    } = body

    const resolvedAction = String(action || acao || '').toUpperCase()
    if (!VALID_ACTIONS.has(resolvedAction)) {
        return NextResponse.json({ erro: 'Ação de auditoria inválida' }, { status: 400 })
    }

    const { data, error } = await supabase
        .from('audit_logs')
        .insert({
            tabela: tabela || null,
            registro_id: registro_id ? String(registro_id) : null,
            action: resolvedAction,
            target: target || null,
            dados_anteriores: dados_anteriores || null,
            dados_novos: dados_novos || null,
            user_id: user.id,
            user_name: profile?.nome || user.email || 'Usuario',
            description: description || descricao || null,
            created_at: new Date().toISOString()
        })
        .select()

    if (error) {
        console.error('[POST /api/auditoria] Error inserting audit log:', error)
        return NextResponse.json({ erro: error.message }, { status: 500 })
    }

    return NextResponse.json(data[0], { status: 201 })
}
