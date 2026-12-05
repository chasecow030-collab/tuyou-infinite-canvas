"use client";

import { Button, Card, Flex, Typography } from "antd";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useUserStore } from "@/stores/use-user-store";
import { fetchUpdateStatus, requestUpdate } from "@/services/api/studio-update";

export default function StudioUpdatePage() {
    const token = useUserStore((s) => s.token);
    const status = useQuery({
        queryKey: ["studio-update", token],
        queryFn: () => fetchUpdateStatus(token),
        enabled: Boolean(token),
        refetchInterval: 4000,
        retry: false,
    });
    const action = useMutation({
        mutationFn: (mode: "check" | "upgrade") => requestUpdate(token, mode),
        onSuccess: () => { void status.refetch(); },
    });
    const info = status.data;
    const busy = action.isPending || info?.status.startsWith("进行中");
    return (
        <main className="p-3 md:p-6">
            <Card title="兔邮画布版本">
                <Flex vertical gap={16} align="start">
                    <Typography.Text>当前版本　{info?.current || "读取中"}</Typography.Text>
                    <Typography.Text>可用版本　{info?.latest || "请检查更新"}</Typography.Text>
                    <Typography.Text role="status">
                        {action.error?.message || (status.isError ? "暂时无法连接画布，正在重试" : info && !info.ready ? "请先在旧机安装升级服务" : info?.status)}
                    </Typography.Text>
                    <Flex wrap gap={8}>
                        <Button disabled={!info?.ready || busy} onClick={() => action.mutate("check")}>检查更新</Button>
                        <Button type="primary" disabled={!info?.ready || busy || !info.latest || info.current === info.latest} onClick={() => action.mutate("upgrade")}>立即升级</Button>
                    </Flex>
                    <Typography.Text type="secondary">升级前请保存画布。切换版本时服务会短暂重启。</Typography.Text>
                    <a href="https://github.com/chasecow030-collab/tuyou-infinite-canvas/tree/studio" target="_blank" rel="noreferrer">兔邮版本源码</a>
                </Flex>
            </Card>
        </main>
    );
}
