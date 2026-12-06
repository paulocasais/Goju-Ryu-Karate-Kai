import { getAuthContext } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'

// GET /api/noticias - Lista notícias (público vê apenas publicadas; admin vê todas)
export async function GET(request) {
    const { profile, supabase } = await getAuthContext()
    const isAdmin = profile?.tipo === 'admin'

    const { searchParams } = new URL(request.url)
    const publicado = searchParams.get('publicado')
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '10')
    const offset = (page - 1) * limit

    let query = supabase
        .from('noticias')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)

    if (!isAdmin) {
        query = query.eq('publicado', true)
    } else if (publicado !== null) {
        query = query.eq('publicado', publicado === 'true')
    }

    const { data, error, count } = await query

    if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

    return NextResponse.json({
        noticias: data || [],
        total: count,
        page,
        limit,
        totalPages: Math.ceil((count || 0) / limit)
    })
}

// POST /api/noticias - Publica nova notícia (Admin apenas)
export async function POST(request) {
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile || profile.tipo !== 'admin') {
        return NextResponse.json({ erro: 'Apenas administradores podem publicar notícias' }, { status: 403 })
    }

    const body = await request.json()
    if (!body.titulo || !String(body.titulo).trim()) {
        return NextResponse.json({ erro: 'Título é obrigatório' }, { status: 400 })
    }

    const payload = {
        titulo: String(body.titulo).trim(),
        resumo: body.resumo ?? null,
        conteudo: body.conteudo ?? null,
        imagem_url: body.imagem_url ?? null,
        publicado: Boolean(body.publicado),
        destaque: Boolean(body.destaque),
        created_at: new Date().toISOString()
    }

    const { data, error } = await supabase
        .from('noticias')
        .insert(payload)
        .select()

    if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

    return NextResponse.json({ noticia: data[0] }, { status: 201 })
}
