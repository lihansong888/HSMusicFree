import React, { useEffect, useState } from "react";
import {
    Image,
    ScrollView,
    StyleSheet,
    TouchableOpacity,
    View,
} from "react-native";
import rpx from "@/utils/rpx";
import { ImgAsset } from "@/constants/assetsConst";
import ThemeText from "@/components/base/themeText";
import LinkText from "@/components/base/linkText";
import useCheckUpdate from "@/hooks/useCheckUpdate.ts";
import useOrientation from "@/hooks/useOrientation";
import Divider from "@/components/base/divider";
import { fetchRemoteAboutConfig, IRemoteAboutConfig } from "@/services/remoteManagement";

function LegacyAboutSetting() {
    const checkAndShowResult = useCheckUpdate();
    const orientation = useOrientation();

    return (
        <View
            style={[
                style.wrapper,
                orientation === "horizontal"
                    ? {
                        flexDirection: "row",
                    }
                    : null,
            ]}>
            <View
                style={[
                    style.header,
                    orientation === "horizontal" ? style.horizontalSize : null,
                ]}>
                <TouchableOpacity
                    onPress={() => {
                        checkAndShowResult(true);
                    }}>
                    <Image
                        source={ImgAsset.author}
                        style={style.image}
                        resizeMode="contain"
                    />
                </TouchableOpacity>
                <ThemeText style={style.margin}>软件作者: 猫头猫</ThemeText>
                <ThemeText style={style.margin}>
                    公众号: 【一只猫头猫】
                </ThemeText>
                <View style={style.contactContainer}>
                    <ThemeText style={style.margin}>
                        B站:{" "}
                        <LinkText linkTo="https://space.bilibili.com/12866223">
                            不想睡觉猫头猫
                        </LinkText>
                    </ThemeText>
                    <ThemeText style={style.margin}>
                        小红书:{" "}
                        <LinkText linkTo="https://www.xiaohongshu.com/user/profile/5ce6085200000000050213a6?xsec_token=YBqVNCKP4kpvphpU5sZI8WC93c5JINc3NhGtRBymgKvuo%3D&xsec_source=app_share&xhsshare=CopyLink&appuid=5ce6085200000000050213a6&apptime=1747275535&share_id=faef5820564a43be80e5b77da887e4b9&share_channel=copy_link">
                            一只猫头猫
                        </LinkText>
                    </ThemeText>
                </View>
            </View>
            <ScrollView
                contentContainerStyle={style.scrollViewContainer}
                style={style.scrollView}>
                <ThemeText fontSize="title">开发者的话: </ThemeText>
                <ThemeText style={style.content}>
                    软件作者是<ThemeText fontWeight="bold">猫头猫</ThemeText>
                    🐱，不是猫头鹰🦉，也不是什么其他的奇奇怪怪。软件没有其他版本，如果你下载到了付费版/广告版/挂羊头卖狗肉版，那说明你被坏蛋骗了😒。
                </ThemeText>
                <ThemeText style={style.content}>
                    软件相关信息会发布在公众号【
                    <ThemeText fontWeight="bold">一只猫头猫</ThemeText>
                    】中👇，也简单做了个
                    <LinkText linkTo="https://musicfree.catcat.work">
                        官方网站
                    </LinkText>
                    。（手机版和桌面版的）下载地址、使用方式、插件开发方式、常见问题都在站点中。
                </ThemeText>
                <Image
                    source={ImgAsset.wechatChannel}
                    style={style.wcChannel}
                />
                <Divider style={style.content} />

                <ThemeText style={style.content}>
                    本软件完全免费，并基于{" "}
                    <ThemeText fontWeight="bold">AGPL3.0 协议</ThemeText>{" "}
                    开源，如果需要使用此代码进行二次开发，请遵守如下约定：
                </ThemeText>

                <ThemeText style={style.content}>
                    1. 二次分发版必须同样遵循 AGPL 3.0 协议，开源且免费
                </ThemeText>
                <ThemeText style={style.content}>
                    2. 合法合规使用代码，不要用于商业用途;
                    修改后的软件造成的任何问题由使用此代码的开发者承担
                </ThemeText>
                <ThemeText style={style.content}>
                    3.
                    打包、二次分发时请保留代码出处：https://github.com/maotoumao/MusicFree
                </ThemeText>
                <ThemeText style={style.content}>
                    4. 如果开源协议变更，将在此 Github 仓库更新，不另行通知
                </ThemeText>
                <ThemeText style={style.content}>
                    代码已开源到{" "}
                    <LinkText linkTo="https://github.com/maotoumao/MusicFree">
                        Github
                    </LinkText>
                    ，如果打不开试试把链接中的 github 换成 gitcode。
                </ThemeText>

                <Divider style={style.content} />

                <ThemeText style={style.content}>
                    本软件需要通过插件来完成包括播放、搜索在内的大部分功能，如果你是从第三方下载的插件，
                    <ThemeText fontWeight="bold">
                        请一定谨慎识别这些插件的安全性，保护好自己。（注意：插件以及插件可能产生的数据与本软件无关，请使用者合理合法使用。）
                    </ThemeText>
                </ThemeText>

                <ThemeText style={style.content}>
                    <ThemeText fontWeight="bold">
                        还请注意本软件只是个人的业余项目，距离稳定版也有很长一段距离。
                    </ThemeText>
                    如果你在找成熟稳定的音乐软件，可以考虑其他优秀的软件。当然我会一直维护，让它变得尽可能的完善一些。业余时间用爱发电，进度慢还请见谅。
                </ThemeText>

                <ThemeText style={style.content}>
                    如果有问题或者建议，可以直接去 Github issue
                    区留言，也可以去公众号【一只猫头猫】留言，也可以去{" "}
                    <LinkText linkTo="https://qun.qq.com/qqweb/qunpro/share?_wv=3&_wwv=128&appChannel=share&inviteCode=1XgzeY8LfIa&businessType=9&from=246610&biz=ka&mainSourceId=share&subSourceId=others&jumpsource=shorturl">
                        QQ 频道
                    </LinkText>{" "}
                    发帖。
                </ThemeText>

                <ThemeText style={style.content}>
                    开发这个软件的最初目的是自用，顺便分享出来给有需要的人。如果这个软件能对你有些帮助，那这就是
                    MusicFree 存在的意义。
                </ThemeText>

                <ThemeText style={style.content}>by: 猫头猫</ThemeText>
            </ScrollView>
        </View>
    );
}

function RemoteAboutSetting({ config }: { config: IRemoteAboutConfig }) {
    const checkAndShowResult = useCheckUpdate();
    const orientation = useOrientation();
    const header = config.header;
    return (
        <View style={[
            style.wrapper,
            orientation === "horizontal" ? { flexDirection: "row" } : null,
        ]}>
            <View style={[
                style.header,
                orientation === "horizontal" ? style.horizontalSize : null,
            ]}>
                {header.avatar ? (
                    <TouchableOpacity onPress={() => checkAndShowResult(true)}>
                        <Image source={{ uri: header.avatar }} style={style.image} resizeMode="contain" />
                    </TouchableOpacity>
                ) : null}
                {header.name ? <ThemeText style={style.margin}>{header.name}</ThemeText> : null}
                <View style={style.contactContainer}>
                    {(header.contacts || []).map((item, index) => (
                        <ThemeText key={index} style={style.margin}>
                            {item.label}:{" "}
                            {item.url ? <LinkText linkTo={item.url}>{item.value}</LinkText> : item.value}
                        </ThemeText>
                    ))}
                </View>
            </View>
            <ScrollView contentContainerStyle={style.scrollViewContainer} style={style.scrollView}>
                {config.body.map((block, index) => {
                    if (block.type === "heading") {
                        return <ThemeText key={index} fontSize="title" style={style.content}>{block.text}</ThemeText>;
                    }
                    if (block.type === "text") {
                        return <ThemeText key={index} style={style.content} fontWeight={block.bold ? "bold" : undefined}>{block.text}</ThemeText>;
                    }
                    if (block.type === "link") {
                        return <ThemeText key={index} style={style.content}><LinkText linkTo={block.url}>{block.label}</LinkText></ThemeText>;
                    }
                    if (block.type === "image") {
                        return (
                            <View key={index} style={style.content}>
                                <Image source={{ uri: block.url || "" }} style={style.remoteImage} resizeMode="contain" />
                                {block.caption ? <ThemeText style={style.imageCaption}>{block.caption}</ThemeText> : null}
                            </View>
                        );
                    }
                    if (block.type === "divider") return <Divider key={index} style={style.content} />;
                    return null;
                })}
                {/* AGPL 要求保留原项目出处，不受远程配置控制 */}
                <ThemeText style={style.content}>
                    本应用基于开源项目 MusicFree（作者：猫头猫，AGPL-3.0）二次开发。
                    <LinkText linkTo="https://github.com/maotoumao/MusicFree">原项目地址</LinkText>
                    {"  "}
                    <LinkText linkTo="https://github.com/lihansong888/HSMusicFree">本版源码</LinkText>
                </ThemeText>
            </ScrollView>
        </View>
    );
}

export default function AboutSetting() {
    const [remoteConfig, setRemoteConfig] = useState<IRemoteAboutConfig | null>(null);
    useEffect(() => {
        let mounted = true;
        fetchRemoteAboutConfig().then(config => {
            if (mounted && config) setRemoteConfig(config);
        });
        return () => { mounted = false; };
    }, []);
    return remoteConfig ? <RemoteAboutSetting config={remoteConfig} /> : <LegacyAboutSetting />;
}

const style = StyleSheet.create({
    wrapper: {
        width: "100%",
        flex: 1,
    },
    header: {
        width: rpx(750),
        height: rpx(400),
        justifyContent: "center",
        alignItems: "center",
    },
    contactContainer: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: rpx(24),
    },
    horizontalSize: {
        width: rpx(600),
        height: "100%",
    },
    image: {
        width: rpx(150),
        height: rpx(150),
        borderRadius: rpx(28),
    },
    margin: {
        marginTop: rpx(24),
    },
    content: {
        marginTop: rpx(24),
        lineHeight: rpx(48),
    },
    remoteImage: {
        width: rpx(520),
        height: rpx(360),
        alignSelf: "center",
    },
    imageCaption: {
        textAlign: "center",
        marginTop: rpx(12),
    },
    wcChannel: {
        width: rpx(330),
        height: rpx(330),
        marginLeft: rpx(210),
        marginTop: rpx(24),
    },
    scrollView: {
        flex: 1,
        paddingHorizontal: rpx(24),
        paddingVertical: rpx(48),
    },
    scrollViewContainer: {
        paddingBottom: rpx(96),
    },
});
