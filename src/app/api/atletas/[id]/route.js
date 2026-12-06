import { getAuthContext } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'

// GET /api/atletas/[id]
export async function GET(request, { params }) {
    const { id } = params
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile) return NextResponse.json({ erro: 'Perfil não encontrado' }, { status: 404 })

    const { data, error } = await supabase
        .from('atletas')
        .select(`
            *,
            profiles!id (
                nome,
                email,
                telefone
            ),
            filiais!filial_id (
                nome,
                cidade,
                estado
            ),
            exames_candidatos (
                id,
                grau_atual,
                grau_solicitado,
                data_exame,
                status,
                resultado
            )
        `)
        .eq('id', id)
        .single()

    if (error || !data) return NextResponse.json({ erro: error?.message || 'Atleta não encontrado' }, { status: 404 })

    const isAdmin = profile.tipo === 'admin'
    const isOwner = user.id === id
    const isOwnFilial = profile.tipo === 'filial' && data.filial_id === user.id

    if (!isAdmin && !isOwner && !isOwnFilial) {
        return NextResponse.json({ erro: 'Acesso negado' }, { status: 403 })
    }

    const mapped = {
        ...data,
        nome: data.profiles?.nome || '',
        email: data.email || data.profiles?.email || '',
        telefone: data.telefone || data.profiles?.telefone || '',
        filial_nome: data.filiais?.nome || ''
    }

    return NextResponse.json(mapped)
}

// PATCH /api/atletas/[id]
export async function PATCH(request, { params }) {
    const { id } = params
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile) return NextResponse.json({ erro: 'Perfil não encontrado' }, { status: 404 })

    const { data: existingAtleta } = await supabase
        .from('atletas')
        .select('id, filial_id')
        .eq('id', id)
        .maybeSingle()

    if (!existingAtleta) {
        return NextResponse.json({ erro: 'Atleta não encontrado' }, { status: 404 })
    }

    const isAdmin = profile.tipo === 'admin'
    const isOwner = user.id === id
    const isOwnFilial = profile.tipo === 'filial' && existingAtleta.filial_id === user.id

    if (!isAdmin && !isOwner && !isOwnFilial) {
        return NextResponse.json({ erro: 'Acesso negado' }, { status: 403 })
    }

    const body = await request.json()

    // Somente administradores podem alterar status de aprovação/suspensão
    if (body.status !== undefined && !isAdmin) {
        return NextResponse.json({ erro: 'Apenas administradores podem alterar o status do atleta' }, { status: 403 })
    }

    const normalizedStatus = body.status !== undefined
        ? (body.status === 'aprovado' ? 'ativo' : (body.status === 'reprovado' ? 'reprovado' : body.status))
        : undefined

    // 1. Update profiles table if name/email/phone/status is updated
    const profileUpdatePayload = {}
    if (body.nome !== undefined) profileUpdatePayload.nome = body.nome
    if (body.email !== undefined && isAdmin) profileUpdatePayload.email = body.email
    if (body.telefone !== undefined) profileUpdatePayload.telefone = body.telefone
    if (normalizedStatus !== undefined && isAdmin) {
        profileUpdatePayload.status = normalizedStatus
    }

    if (Object.keys(profileUpdatePayload).length > 0) {
        profileUpdatePayload.updated_at = new Date().toISOString()
        const { error: profileError } = await supabase
            .from('profiles')
            .update(profileUpdatePayload)
            .eq('id', id)

        if (profileError) return NextResponse.json({ erro: profileError.message }, { status: 500 })
    }

    // Update Auth Metadata if needed
    if (body.nome || (normalizedStatus && isAdmin) || body.cpf) {
        const authMeta = {}
        if (body.nome) authMeta.nome = body.nome
        if (normalizedStatus && isAdmin) authMeta.status = normalizedStatus
        if (body.cpf) authMeta.cpf = body.cpf
        try {
            await supabase.auth.admin.updateUserById(id, {
                user_metadata: authMeta
            })
        } catch (err) {
            console.warn('⚠️ Erro ao atualizar metadados do auth:', err.message)
        }
    }

    // Sync faixa only when modalidades or faixa is explicitly provided
    const firstGraduacao = Array.isArray(body.modalidades)
        ? (body.modalidades[0]?.graduacao ?? body.faixa)
        : body.faixa

    // 2. Update atletas details (somente campos enviados no payload)
    const atletaUpdatePayload = {
        sexo: body.sexo,
        data_nascimento: body.data_nascimento,
        telefone: body.telefone,
        email: isAdmin ? body.email : undefined,
        endereco: body.endereco,
        cidade: body.cidade,
        uf: body.uf,
        nome_professor: body.nome_professor,
        modalidades: (isAdmin || isOwnFilial) ? body.modalidades : undefined,
        faixa: (isAdmin || isOwnFilial) ? firstGraduacao : undefined,
        status: isAdmin ? normalizedStatus : undefined,
        cpf: body.cpf,
        filial_id: body.filial_id,
        responsavel_nome: body.responsavel_nome,
        responsavel_cpf: body.responsavel_cpf,
        responsavel_email: body.responsavel_email,
        responsavel_telefone: body.responsavel_telefone,
        updated_at: new Date().toISOString()
    }

    // Clean up undefined properties to avoid overwriting values in Postgres
    Object.keys(atletaUpdatePayload).forEach(key => {
        if (atletaUpdatePayload[key] === undefined) {
            delete atletaUpdatePayload[key]
        }
    })

    const { data: atletaData, error: atletaError } = await supabase
        .from('atletas')
        .update(atletaUpdatePayload)
        .eq('id', id)
        .select(`
            *,
            profiles!id (
                nome,
                email,
                telefone
            ),
            filiais!filial_id (
                nome,
                cidade,
                estado
            )
        `)

    if (atletaError) return NextResponse.json({ erro: atletaError.message }, { status: 500 })
    if (!atletaData || atletaData.length === 0) {
        return NextResponse.json({ erro: 'Atleta não encontrado' }, { status: 404 })
    }

    const updatedAtleta = {
        ...atletaData[0],
        nome: atletaData[0].profiles?.nome || '',
        email: atletaData[0].email || atletaData[0].profiles?.email || '',
        telefone: atletaData[0].telefone || atletaData[0].profiles?.telefone || '',
        filial_nome: atletaData[0].filiais?.nome || ''
    }

    return NextResponse.json(updatedAtleta)
}

// DELETE /api/atletas/[id] - Soft delete (Admin only)
export async function DELETE(request, { params }) {
    const { id } = params
    const { user, profile, supabase } = await getAuthContext()
    if (!user) return NextResponse.json({ erro: 'Não autorizado' }, { status: 401 })
    if (!profile || profile.tipo !== 'admin') {
        return NextResponse.json({ erro: 'Apenas administradores podem desativar atletas' }, { status: 403 })
    }

    // Garante que o alvo realmente é um atleta (evita suspender admin/filial por engano)
    const { data: targetAtleta } = await supabase
        .from('atletas')
        .select('id')
        .eq('id', id)
        .maybeSingle()

    if (!targetAtleta) {
        return NextResponse.json({ erro: 'Atleta não encontrado' }, { status: 404 })
    }

    const { error: profileError } = await supabase
        .from('profiles')
        .update({ status: 'suspenso', updated_at: new Date().toISOString() })
        .eq('id', id)

    const { error: atletaError } = await supabase
        .from('atletas')
        .update({ status: 'suspenso', updated_at: new Date().toISOString() })
        .eq('id', id)

    if (profileError || atletaError) {
        const msg = profileError?.message || atletaError?.message
        return NextResponse.json({ erro: msg }, { status: 500 })
    }

    return NextResponse.json({ success: true })
}
