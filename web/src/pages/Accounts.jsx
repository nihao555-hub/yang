import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink, LogIn, Pencil, Plus, Power, RefreshCw, Search, Trash2, Users,
} from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { api, useApi, onWs } from '../api.js';
import {
  ConfirmDialog, EmptyState, Modal, StatusPill, useToast,
} from '../ui.jsx';
import { avatarGradient, initials, nf, STATUS_META } from '../utils.js';

const EMPTY_FORM = { name: '', handle: '', group_name: '', persona: '', proxy: '', notes: '' };

export default function Accounts() {
  const toast = useToast();
  const accountsApi = useApi('/accounts');
  const overviewApi = useApi('/stats/overview');
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('全部');
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState({});
  const [checkingAll, setCheckingAll] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const accounts = accountsApi.data || [];
  const stats = overviewApi.data;

  const refresh = () => { accountsApi.reload(true); overviewApi.reload(true); };

  useEffect(() => onWs((msg) => {
    if (['account', 'accounts_changed', 'task_status'].includes(msg.type)) refresh();
    if (msg.type === 'account' && msg.account) {
      setBusy((b) => ({ ...b, [msg.account.id]: false }));
    }
  }), []);

  const groups = useMemo(
    () => ['全部', ...new Set(accounts.map((a) => a.group_name || '未分组'))],
    [accounts]
  );
  const filtered = accounts.filter((a) => {
    const q = search.trim().toLowerCase();
    const hitSearch = !q || a.name.toLowerCase().includes(q) || (a.handle || '').toLowerCase().includes(q);
    const hitGroup = group === '全部' || (a.group_name || '未分组') === group;
    return hitSearch && hitGroup;
  });

  const todayMap = useMemo(() => {
    const map = new Map();
    for (const p of stats?.per_account || []) map.set(p.id, p);
    return map;
  }, [stats]);

  const openCreate = () => setModal({ mode: 'create', form: { ...EMPTY_FORM } });
  const openEdit = (a) => setModal({
    mode: 'edit',
    id: a.id,
    form: {
      name: a.name, handle: a.handle || '', group_name: a.group_name || '',
      persona: a.persona || '', proxy: a.proxy || '', notes: a.notes || '',
    },
  });

  const setForm = (patch) => setModal((m) => ({ ...m, form: { ...m.form, ...patch } }));

  const save = async () => {
    const f = modal.form;
    if (!f.name.trim()) return toast('请填写账号名称', 'error');
    setSaving(true);
    try {
      if (modal.mode === 'create') {
        await api('/accounts', { method: 'POST', body: JSON.stringify(f) });
        toast('账号已添加，点击「登录 TikTok」完成授权', 'success');
      } else {
        await api(`/accounts/${modal.id}`, { method: 'PATCH', body: JSON.stringify(f) });
        toast('账号信息已更新', 'success');
      }
      setModal(null);
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const login = async (a) => {
    setBusy((b) => ({ ...b, [a.id]: 'login' }));
    try {
      await api(`/accounts/${a.id}/login`, { method: 'POST' });
      toast('已打开 TikTok 登录窗口，请在浏览器中扫码或登录（成功后会自动识别）', 'info');
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [a.id]: false }));
    }
  };

  const check = async (a) => {
    setBusy((b) => ({ ...b, [a.id]: 'check' }));
    try {
      const res = await api(`/accounts/${a.id}/check`, { method: 'POST' });
      toast(res.logged_in ? `「${a.name}」登录状态有效` : `「${a.name}」尚未登录`, res.logged_in ? 'success' : 'error');
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [a.id]: false }));
    }
  };

  const closeBrowser = async (a) => {
    try {
      await api(`/accounts/${a.id}/close`, { method: 'POST' });
      toast('浏览器环境已关闭', 'info');
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const checkAll = async () => {
    setCheckingAll(true);
    let ok = 0;
    for (const a of accounts) {
      try {
        const res = await api(`/accounts/${a.id}/check`, { method: 'POST' });
        if (res.logged_in) ok++;
      } catch { /* ignore */ }
    }
    setCheckingAll(false);
    refresh();
    toast(`检测完成：${ok}/${accounts.length} 个账号登录有效`, ok === accounts.length ? 'success' : 'info');
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/accounts/${confirmDel.id}`, { method: 'DELETE' });
      toast('账号已删除', 'success');
      setConfirmDel(null);
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <TextInput
          label="搜索账号"
          isLabelHidden
          size="sm"
          width={240}
          value={search}
          onChange={setSearch}
          placeholder="搜索账号名称 / 用户名"
        />
        <Selector
          label="账号分组"
          isLabelHidden
          size="sm"
          variant="secondary"
          value={group}
          onChange={setGroup}
          options={groups}
        />
        <div style={{ flex: 1 }} />
        <Button
          label="全部检测"
          variant="secondary"
          icon={<Icon icon={RefreshCw} size="sm" />}
          isLoading={checkingAll}
          isDisabled={!accounts.length}
          onClick={checkAll}
        />
        <Button
          label="新增账号"
          variant="primary"
          icon={<Icon icon={Plus} size="sm" />}
          onClick={openCreate}
        />
      </HStack>

      {filtered.length ? (
        <div className="ax-grid-3">
          {filtered.map((a) => {
            const meta = STATUS_META[a.status] || STATUS_META.offline;
            const st = todayMap.get(a.id) || { watch: 0, like: 0, comment: 0 };
            const working = busy[a.id];
            return (
              <Card key={a.id} padding={4}>
                <VStack gap={3}>
                  <HStack gap={3} vAlign="start">
                    <div className="ax-avatar lg" style={{ background: avatarGradient(a.name) }}>{initials(a.name)}</div>
                    <VStack gap={1} style={{ flex: 1, minWidth: 0 }}>
                      <HStack gap={2} vAlign="center" hAlign="between">
                        <Heading level={3} maxLines={1}>{a.name}</Heading>
                        <StatusPill tone={a.running_tasks ? 'cyan' : meta.tone}>{a.running_tasks ? '运行中' : meta.label}</StatusPill>
                      </HStack>
                      <Text type="supporting" color="secondary" maxLines={1}>{a.handle || '未填写 TikTok 用户名'}</Text>
                      <HStack gap={1} wrap="wrap">
                        <Badge variant="neutral" label={a.group_name || '未分组'} />
                        {a.proxy && <Badge variant="blue" label="已配置代理" />}
                        {a.browser_open && <Badge variant="teal" label="浏览器在线" />}
                      </HStack>
                    </VStack>
                  </HStack>

                  <Text type="supporting" color="secondary" maxLines={2}>
                    {a.persona || '暂无账号人设说明'}
                  </Text>

                  <HStack gap={4} hAlign="between">
                    {[['今日观看', st.watch], ['今日点赞', st.like], ['今日评论', st.comment]].map(([label, value]) => (
                      <VStack gap={0} key={label} style={{ alignItems: 'flex-start' }}>
                        <Text type="body" weight="semibold">{nf(value)}</Text>
                        <Text type="supporting" color="secondary">{label}</Text>
                      </VStack>
                    ))}
                  </HStack>

                  <HStack gap={1} wrap="wrap">
                    <Button
                      label={a.logged_in ? '重新登录' : '登录 TikTok'}
                      variant="secondary"
                      size="sm"
                      icon={<Icon icon={LogIn} size="sm" />}
                      isLoading={working === 'login'}
                      onClick={() => login(a)}
                    />
                    <Button
                      label="检测"
                      variant="ghost"
                      size="sm"
                      icon={<Icon icon={RefreshCw} size="sm" />}
                      isLoading={working === 'check'}
                      onClick={() => check(a)}
                    />
                    <div style={{ flex: 1 }} />
                    {a.browser_open && (
                      <IconButton label="关闭浏览器" variant="ghost" size="sm" icon={<Icon icon={Power} size="sm" />} onClick={() => closeBrowser(a)} />
                    )}
                    <IconButton label="编辑账号" variant="ghost" size="sm" icon={<Icon icon={Pencil} size="sm" />} onClick={() => openEdit(a)} />
                    <IconButton label="删除账号" variant="ghost" size="sm" icon={<Icon icon={Trash2} size="sm" />} onClick={() => setConfirmDel(a)} />
                  </HStack>
                </VStack>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card padding={6}>
          <EmptyState
            icon={Users}
            title={accounts.length ? '没有匹配的账号' : '还没有绑定账号'}
            desc={accounts.length ? '换个关键词或分组试试。' : '添加你的 TikTok 账号，系统会为每个账号创建独立的浏览器环境，登录状态保存在本地。'}
            action={<Button label="新增账号" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={openCreate} />}
          />
        </Card>
      )}

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? '新增 TikTok 账号' : '编辑账号'}
        subtitle="账号信息仅保存在本地。登录时会在浏览器窗口中打开 TikTok 官网。"
        footer={
          <>
            <Button label="取消" variant="secondary" onClick={() => setModal(null)} />
            <Button label="保存账号" variant="primary" isLoading={saving} onClick={save} />
          </>
        }
      >
        {modal && (
          <VStack gap={3}>
            <div className="ax-form-grid">
              <TextInput label="账号名称" isRequired value={modal.form.name} placeholder="例如：Luna 美妆种草"
                onChange={(v) => setForm({ name: v })} />
              <TextInput label="TikTok 用户名" value={modal.form.handle} placeholder="@yourhandle"
                onChange={(v) => setForm({ handle: v })} />
              <TextInput label="分组" value={modal.form.group_name} placeholder="例如：美妆矩阵"
                onChange={(v) => setForm({ group_name: v })} />
              <TextInput label="代理地址" isOptional value={modal.form.proxy} placeholder="http://user:pass@host:port"
                onChange={(v) => setForm({ proxy: v })} />
            </div>
            <TextInput label="账号人设" value={modal.form.persona} placeholder="内容方向、目标人群，帮助团队统一运营思路"
              onChange={(v) => setForm({ persona: v })} />
            <TextArea label="备注" value={modal.form.notes} placeholder="发布节奏、协作说明等" rows={3}
              onChange={(v) => setForm({ notes: v })} />
            <HStack gap={1} vAlign="center">
              <Icon icon={ExternalLink} size="xsm" />
              <Text type="supporting" color="secondary">
                保存后点击「登录 TikTok」，在浏览器中扫码登录即可，账号密码不会经过本系统。
              </Text>
            </HStack>
          </VStack>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDel}
        title="删除账号"
        message={`确定删除「${confirmDel?.name || ''}」吗？该账号的本地登录环境、任务和互动记录将一并删除，操作不可撤销。`}
        onClose={() => setConfirmDel(null)}
        onConfirm={remove}
        busy={deleting}
      />
    </>
  );
}
