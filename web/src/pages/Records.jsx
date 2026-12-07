import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink, Eye, Heart, Library, MessageSquareText, Plus, Trash2, Upload,
} from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { TabList, Tab } from '@astryxdesign/core/TabList';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { api, useApi, onWs } from '../api.js';
import {
  ConfirmDialog, EmptyState, Modal, TypeBadge, useToast,
} from '../ui.jsx';
import { formatDateTime, nf, TYPE_META } from '../utils.js';

const TYPE_OPTIONS = [
  { value: '', label: '全部类型' },
  { value: 'watch', label: '观看' },
  { value: 'like', label: '点赞' },
  { value: 'comment', label: '评论' },
];

export default function Records() {
  const toast = useToast();
  const [tab, setTab] = useState('flows');
  const [type, setType] = useState('');
  const [accountId, setAccountId] = useState('');
  const [commentsModal, setCommentsModal] = useState(null);
  const [savingComment, setSavingComment] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const timer = useRef(null);

  const query = `/actions?limit=300${type ? `&type=${type}` : ''}${accountId ? `&account_id=${accountId}` : ''}`;
  const actionsApi = useApi(query);
  const accountsApi = useApi('/accounts');
  const commentsApi = useApi('/comments');

  const actions = actionsApi.data || [];
  const accounts = accountsApi.data || [];
  const comments = commentsApi.data || [];

  useEffect(() => onWs((msg) => {
    if (msg.type === 'comments_changed') commentsApi.reload(true);
    if (msg.type === 'task_progress' || msg.type === 'task_status') {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => actionsApi.reload(true), 1600);
    }
  }), [actionsApi.reload, commentsApi.reload]);

  const deleteComment = async () => {
    setDeleting(true);
    try {
      await api(`/comments/${confirmDel.id}`, { method: 'DELETE' });
      toast('评论素材已删除', 'success');
      setConfirmDel(null);
      commentsApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const submitComment = async () => {
    const f = commentsModal;
    if (!f.text.trim()) return toast('请输入评论内容', 'error');
    setSavingComment(true);
    try {
      if (f.bulk) {
        const texts = f.text.split('\n').map((t) => t.trim()).filter(Boolean);
        if (!texts.length) throw new Error('请至少输入一条评论');
        await api('/comments', { method: 'POST', body: JSON.stringify({ texts, category: f.category }) });
        toast(`已添加 ${texts.length} 条评论素材`, 'success');
      } else {
        await api('/comments', { method: 'POST', body: JSON.stringify({ text: f.text, category: f.category }) });
        toast('评论素材已添加', 'success');
      }
      setCommentsModal(null);
      commentsApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSavingComment(false);
    }
  };

  const counts = actions.reduce((acc, a) => { acc[a.type] = (acc[a.type] || 0) + 1; return acc; }, {});
  const accountOptions = [{ value: '', label: '全部账号' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))];

  const columns = [
    {
      key: 'created_at', header: '时间', width: pixel(126),
      renderCell: (a) => <Text type="supporting" color="secondary">{formatDateTime(a.created_at)}</Text>,
    },
    {
      key: 'account_name', header: '账号', width: proportional(1, { minWidth: 120 }),
      renderCell: (a) => <Text type="body" weight="medium" maxLines={1}>{a.account_name}</Text>,
    },
    {
      key: 'type', header: '类型', width: pixel(86),
      renderCell: (a) => {
        const meta = TYPE_META[a.type] || TYPE_META.watch;
        return <TypeBadge type={a.type} label={meta.label} color={meta.color} />;
      },
    },
    {
      key: 'video_title', header: '视频', width: proportional(2, { minWidth: 180 }),
      renderCell: (a) => (
        <Text type="body" maxLines={1}>
          {a.video_url ? (
            <a href={a.video_url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-text-accent, #25f4ee)' }}>
              {a.video_title || 'TikTok 视频'} <ExternalLink size={10} style={{ verticalAlign: -1 }} />
            </a>
          ) : (a.video_title || '—')}
        </Text>
      ),
    },
    {
      key: 'comment_text', header: '评论内容', width: proportional(2, { minWidth: 160 }),
      renderCell: (a) => <Text type="body" color="secondary" maxLines={1}>{a.comment_text || '—'}</Text>,
    },
    {
      key: 'status', header: '状态', width: pixel(80),
      renderCell: (a) => <Badge variant={a.status === 'success' ? 'success' : 'neutral'} label={a.status === 'success' ? '成功' : a.status} />,
    },
  ];

  return (
    <>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <TabList value={tab} onChange={setTab}>
          <Tab value="flows" label="互动流水" />
          <Tab value="library" label="评论素材库" />
        </TabList>
        <div style={{ flex: 1 }} />
        <Text type="supporting" color="secondary">
          {tab === 'flows' ? `最近 ${actions.length} 条记录` : `${comments.length} 条素材`}
        </Text>
      </HStack>

      {tab === 'flows' ? (
        <>
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Selector label="筛选账号" isLabelHidden size="sm" variant="secondary" width={180}
              value={accountId} options={accountOptions} onChange={setAccountId} />
            <Selector label="筛选类型" isLabelHidden size="sm" variant="secondary" width={140}
              value={type} options={TYPE_OPTIONS} onChange={setType} />
            <div style={{ flex: 1 }} />
            <HStack gap={1} wrap="wrap">
              <Badge variant="neutral" label={`观看 ${nf(counts.watch || 0)}`} icon={<Icon icon={Eye} size="xsm" />} />
              <Badge variant="pink" label={`点赞 ${nf(counts.like || 0)}`} icon={<Icon icon={Heart} size="xsm" />} />
              <Badge variant="purple" label={`评论 ${nf(counts.comment || 0)}`} icon={<Icon icon={MessageSquareText} size="xsm" />} />
            </HStack>
          </HStack>

          <Card padding={2}>
            <Table
              data={actions}
              columns={columns}
              idKey="id"
              hasHover
              density="compact"
              emptyState={
                <EmptyState icon={Library} title="暂无互动记录" desc="运行自动化任务后，观看、点赞与评论会实时记录在这里。" compact />
              }
            />
          </Card>
        </>
      ) : (
        <>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text type="supporting" color="secondary">评论素材会按概率随机使用，同一条视频在一次任务中只会评论一次。</Text>
            <div style={{ flex: 1 }} />
            <Button label="批量导入" variant="secondary" icon={<Icon icon={Upload} size="sm" />}
              onClick={() => setCommentsModal({ text: '', category: '通用', bulk: true })} />
            <Button label="添加素材" variant="primary" icon={<Icon icon={Plus} size="sm" />}
              onClick={() => setCommentsModal({ text: '', category: '通用', bulk: false })} />
          </HStack>

          {comments.length ? (
            <div className="ax-grid-3">
              {comments.map((c) => (
                <Card key={c.id} padding={3}>
                  <VStack gap={3} style={{ height: '100%' }}>
                    <Text type="body" color="secondary">“{c.text}”</Text>
                    <HStack gap={2} vAlign="center" hAlign="between" style={{ marginTop: 'auto' }}>
                      <Badge variant="neutral" label={c.category || '通用'} />
                      <HStack gap={1} vAlign="center">
                        <Text type="supporting" color="secondary">已用 {c.used_count || 0} 次</Text>
                        <IconButton label="删除素材" variant="ghost" size="sm" icon={<Icon icon={Trash2} size="sm" />}
                          onClick={() => setConfirmDel(c)} />
                      </HStack>
                    </HStack>
                  </VStack>
                </Card>
              ))}
            </div>
          ) : (
            <Card padding={6}>
              <EmptyState
                icon={MessageSquareText}
                title="评论素材库为空"
                desc="建立一组自然、多元的评论素材，系统会在评论时随机选取，降低重复感。"
                action={<Button label="添加素材" variant="primary" icon={<Icon icon={Plus} size="sm" />}
                  onClick={() => setCommentsModal({ text: '', category: '通用', bulk: true })} />}
              />
            </Card>
          )}
        </>
      )}

      <Modal
        open={!!commentsModal}
        onClose={() => setCommentsModal(null)}
        title={commentsModal?.bulk ? '批量导入评论素材' : '添加评论素材'}
        subtitle={commentsModal?.bulk ? '每行一条评论，适合快速建立素材库。' : '建议准备多种语气与长度的评论，避免重复。'}
        width={540}
        footer={
          <>
            <Button label="取消" variant="secondary" onClick={() => setCommentsModal(null)} />
            <Button label="保存" variant="primary" isLoading={savingComment} onClick={submitComment} />
          </>
        }
      >
        {commentsModal && (
          <VStack gap={3}>
            <TextInput label="素材分类" value={commentsModal.category}
              placeholder="例如：美妆 / 宠物 / 通用"
              onChange={(v) => setCommentsModal({ ...commentsModal, category: v })} />
            <TextArea label="评论内容" rows={commentsModal.bulk ? 9 : 3} value={commentsModal.text}
              placeholder={commentsModal.bulk ? '这个色号也太好看了吧\n请问敏感肌可以用吗？\n收藏了，感谢分享' : '输入一条评论内容'}
              onChange={(v) => setCommentsModal({ ...commentsModal, text: v })} />
          </VStack>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDel}
        title="删除评论素材"
        message={`确定删除「${confirmDel?.text?.slice(0, 30) || ''}」吗？`}
        onClose={() => setConfirmDel(null)}
        onConfirm={deleteComment}
        busy={deleting}
      />
    </>
  );
}
