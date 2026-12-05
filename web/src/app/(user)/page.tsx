"use client";

import { ArrowRight, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { App, Button, Image, Tag } from "antd";
import { useRouter } from "next/navigation";

import { fetchPrompts, type Prompt } from "@/services/api/prompts";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "./canvas/stores/use-canvas-store";

export default function IndexPage() {
    const { message } = App.useApp();
    const router = useRouter();
    const hydrated = useCanvasStore((state) => state.hydrated);
    const [promptShowcase, setPromptShowcase] = useState<Prompt[]>([]);
    const [previewIndex, setPreviewIndex] = useState(0);
    const [previewOpen, setPreviewOpen] = useState(false);

    useEffect(() => {
        void fetchPrompts({ pageSize: 12 })
            .then((data) => setPromptShowcase(data.items))
            .catch((error) => message.error(error instanceof Error ? error.message : "获取提示词失败"));
    }, [message]);

    return (
        <main className="relative h-full overflow-x-hidden overflow-y-auto bg-background bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:16px_16px] text-stone-950 dark:bg-[radial-gradient(rgba(245,245,244,.18)_1px,transparent_1px)] dark:text-stone-100">
            <section className="relative mx-auto min-h-[calc(100vh-4rem)] max-w-7xl px-6">
                <section aria-labelledby="home-title" className="mx-auto flex min-h-[min(760px,calc(100svh-4rem))] flex-col items-center justify-center py-20 text-center">
                    <h1 id="home-title" className="ai-title-aurora text-5xl font-semibold tracking-tight motion-reduce:!animate-none sm:text-7xl lg:text-8xl">兔邮画布</h1>
                    <p className="mt-8 max-w-2xl text-balance text-base leading-8 text-stone-600 sm:text-lg dark:text-stone-400">
                        在<span className="mx-1 border-b-[3px] border-amber-400 px-1 font-medium text-stone-900 dark:text-stone-100">无限画布</span>上生成图像，把
                        <span className="mx-1 rounded-sm bg-sky-200/70 px-1 font-medium text-stone-900 dark:bg-sky-400/25 dark:text-stone-100">图片、文字与图形</span>
                        连成分镜，随时接着创作。
                    </p>
                    <div className="mt-10 flex flex-wrap justify-center gap-3">
                        <Button size="large" type="primary" icon={<ArrowRight className="size-4" />} iconPlacement="end" disabled={!hydrated} onClick={() => {
                            const { createProject, projects } = useCanvasStore.getState();
                            router.push(`/canvas/${createProject(`兔邮画布 ${projects.length + 1}`)}`);
                        }}>开始使用</Button>
                        <Button size="large" href="/canvas">打开画布</Button>
                        <Button size="large" href="https://t.me/tuyouchat" target="_blank" rel="noopener noreferrer" icon={<MessageCircle className="size-4" />}>交流群</Button>
                    </div>
                </section>

                <section className="relative mx-auto mb-20 max-w-6xl border-t border-stone-200 pt-12 dark:border-stone-800">
                    <div className="mb-8 grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-start">
                        <div />
                        <div className="max-w-2xl text-center">
                            <div className="flex flex-wrap items-center justify-center gap-3">
                                <h2 className="text-3xl font-semibold text-stone-950 dark:text-stone-100">沉淀每一次好结果</h2>
                                <Button type="primary" size="middle" href="https://prompts.tdeh.top/" target="_blank" className="-translate-y-[6px]">提示词仓库</Button>
                            </div>
                            <p className="mt-3 text-base leading-7 text-stone-500 dark:text-stone-400">收藏稳定出图的提示词、参考风格和结果图片，让下一次创作从已有经验开始。</p>
                        </div>
                        <Button type="link" href="/prompts" className="justify-self-center md:justify-self-end" icon={<ArrowRight className="size-4" />} iconPlacement="end">
                            提示词库
                        </Button>
                    </div>
                    <div className="grid auto-rows-[210px] gap-4 md:grid-cols-4">
                        {promptShowcase.map((item, index) => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                    setPreviewIndex(index);
                                    setPreviewOpen(true);
                                }}
                                className={cn(
                                    "group relative cursor-pointer overflow-hidden border border-stone-200 bg-stone-100 text-left dark:border-stone-800 dark:bg-stone-900",
                                    index === 0 && "md:col-span-2 md:row-span-2",
                                    index === 3 && "md:col-span-2",
                                )}
                            >
                                <img src={item.coverUrl} alt={item.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/35 to-transparent p-4 text-white">
                                    <div className="mb-2 flex flex-wrap gap-1.5">
                                        {item.tags.slice(0, 2).map((tag) => (
                                            <Tag key={tag} variant="filled" className="m-0 bg-white/15 text-[11px] text-white backdrop-blur">
                                                {tag}
                                            </Tag>
                                        ))}
                                    </div>
                                    <h3 className="text-sm font-medium">{item.title}</h3>
                                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/75">{item.prompt}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </section>
            </section>
            <Image.PreviewGroup
                items={promptShowcase.map((item) => ({
                    src: item.coverUrl,
                    alt: item.title,
                }))}
                preview={{
                    open: previewOpen,
                    current: previewIndex,
                    onOpenChange: setPreviewOpen,
                    onChange: setPreviewIndex,
                }}
            />
        </main>
    );
}
