package com.example.weaponmod;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.ScaledResolution;
import net.minecraft.item.ItemStack;
import net.minecraftforge.client.event.RenderGameOverlayEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.relauncher.Side;

@Mod.EventBusSubscriber(modid = WeaponMod.MODID, value = Side.CLIENT)
public class HudRenderer
{
    @SubscribeEvent
    public static void onRender(RenderGameOverlayEvent.Post event)
    {
        if (event.getType() != RenderGameOverlayEvent.ElementType.TEXT) return;
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.player == null) return;
        ItemStack held = mc.player.getHeldItemMainhand();
        if (!(held.getItem() instanceof GunItem)) return;
        GunItem gun = (GunItem) held.getItem();
        ScaledResolution sr = new ScaledResolution(mc);
        String ammo = "Ammo: " + GunItem.getCurrentAmmo(held) + "/" + gun.getMagazineSize();
        String mode = "Mode: " + gun.getCurrentFireMode(held);
        mc.fontRenderer.drawStringWithShadow(ammo, 4, sr.getScaledHeight() - 20, 0xFFFFFF);
        mc.fontRenderer.drawStringWithShadow(mode, 4, sr.getScaledHeight() - 32, 0xFFFFFF);
    }
}
