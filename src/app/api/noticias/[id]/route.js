import { getAuthContext } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'

// GET /api/noticias/[id]
export async function GET(request, { params }) {
    const { id } = params
    const { profile, supabase } = await getAuthContext()
    const isAdmin = profile?.tipo === 'admin'

    let query = supabase
        .from('noticias')
        .select('*')
        .eq('id', id)

    if (!isAdmin) {
        query = query.eq('publicado', true)
    }

    const { data, error } = await query.single()

    if (error || !data) return NextResponse.json({ erro: 'Notícia não encontrada' }, { status: 404 })

    return NextResponse.json(data)
}

// PATCH /api/noticias/[id] (Admin apenas)
export async function PATCH(request, { params }) {
    const { id } = params
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile || profile.tipo !== 'admin') {
        return NextResponse.json({ erro: 'Apenas administradores podem editar notícias' }, { status: 403 })
    }

    const body = await request.json()
    const updatePayload = { updated_at: new Date().toISOString() }
    const ALLOWED_FIELDS = ['titulo', 'resumo', 'conteudo', 'imagem_url', 'publicado', 'destaque']
    ALLOWED_FIELDS.forEach((field) => {
        if (body[field] !== undefined) updatePayload[field] = body[field]
    })

    const { data, error } = await supabase
        .from('noticias')
        .update(updatePayload)
        .eq('id', id)
        .select()

    if (error) return NextResponse.json({ erro: error.message }, { status: 500 })
    if (!data || data.length === 0) {
        return NextResponse.json({ erro: 'Notícia não encontrada' }, { status: 404 })
    }

    return NextResponse.json({ noticia: data[0] })
}

// DELETE /api/noticias/[id] (Admin apenas)
export async function DELETE(request, { params }) {
    const { id } = params
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile || profile.tipo !== 'admin') {
        return NextResponse.json({ erro: 'Apenas administradores podem excluir notícias' }, { status: 403 })
    }

    const { error } = await supabase.from('noticias').delete().eq('id', id)

    if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

    return NextResponse.json({ success: true })
}
