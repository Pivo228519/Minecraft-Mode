package com.example.weaponmod;

import net.minecraftforge.fml.common.network.NetworkRegistry;
import net.minecraftforge.fml.common.network.simpleimpl.SimpleNetworkWrapper;
import net.minecraftforge.fml.relauncher.Side;

public class PacketHandler
{
    public static final SimpleNetworkWrapper INSTANCE = NetworkRegistry.INSTANCE.newSimpleChannel(WeaponMod.MODID);

    public static void init()
    {
        int id = 0;
        INSTANCE.registerMessage(MessageReload.Handler.class, MessageReload.class, id++, Side.SERVER);
        INSTANCE.registerMessage(MessageShoot.Handler.class, MessageShoot.class, id++, Side.SERVER);
        INSTANCE.registerMessage(MessageDetach.Handler.class, MessageDetach.class, id++, Side.SERVER);
    }
}
