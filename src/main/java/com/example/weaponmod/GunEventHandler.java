package com.example.weaponmod;

import net.minecraft.client.Minecraft;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.ItemStack;
import net.minecraftforge.event.entity.player.AttackEntityEvent;
import net.minecraftforge.event.entity.player.PlayerInteractEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.relauncher.Side;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID)
public class GunEventHandler
{
    private static void handleShoot(EntityPlayer player)
    {
        ItemStack held = player.getHeldItemMainhand();
        if (!(held.getItem() instanceof GunItem)) return;
        if (player.world.isRemote)
        {
            PacketHandler.INSTANCE.sendToServer(new MessageShoot());
            GunItem gun = (GunItem) held.getItem();
            Minecraft mc = Minecraft.getMinecraft();
            if (mc.player == player) ClientEventHandler.applyRecoil(mc, gun, held);
        }
    }

    @SubscribeEvent
    public static void onLeftClickEmpty(PlayerInteractEvent.LeftClickEmpty event)
    {
        if (event.getEntityPlayer() == null) return;
        handleShoot(event.getEntityPlayer());
        ItemStack held = event.getEntityPlayer().getHeldItemMainhand();
        if (held.getItem() instanceof GunItem) event.setCanceled(true);
    }

    @SubscribeEvent
    public static void onLeftClickBlock(PlayerInteractEvent.LeftClickBlock event)
    {
        if (event.getEntityPlayer() == null) return;
        ItemStack held = event.getEntityPlayer().getHeldItemMainhand();
        if (!(held.getItem() instanceof GunItem)) return;
        handleShoot(event.getEntityPlayer());
        event.setCanceled(true);
        event.setCancellationResult(net.minecraft.util.EnumActionResult.SUCCESS);
    }

    @SubscribeEvent
    public static void onAttackEntity(AttackEntityEvent event)
    {
        if (event.getEntityPlayer() == null) return;
        ItemStack held = event.getEntityPlayer().getHeldItemMainhand();
        if (!(held.getItem() instanceof GunItem)) return;
        handleShoot(event.getEntityPlayer());
        event.setCanceled(true);
    }
}
