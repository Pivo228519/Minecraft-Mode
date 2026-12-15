package com.example.weaponmod;

import io.netty.buffer.ByteBuf;
import net.minecraft.entity.player.EntityPlayerMP;
import net.minecraft.item.ItemStack;
import net.minecraft.util.EnumHand;
import net.minecraftforge.fml.common.network.simpleimpl.IMessage;
import net.minecraftforge.fml.common.network.simpleimpl.IMessageHandler;
import net.minecraftforge.fml.common.network.simpleimpl.MessageContext;

public class MessageShoot implements IMessage
{
    public MessageShoot() {}

    @Override
    public void fromBytes(ByteBuf buf) {}

    @Override
    public void toBytes(ByteBuf buf) {}

    public static class Handler implements IMessageHandler<MessageShoot, IMessage>
    {
        @Override
        public IMessage onMessage(MessageShoot message, MessageContext ctx)
        {
            EntityPlayerMP player = ctx.getServerHandler().player;
            player.getServerWorld().addScheduledTask(() -> {
                ItemStack stack = player.getHeldItem(EnumHand.MAIN_HAND);
                if (!(stack.getItem() instanceof GunItem)) return;
                GunItem gun = (GunItem) stack.getItem();
                // server-side validation
                if (player.getCooldownTracker().hasCooldown(gun)) return;
                if (!player.capabilities.isCreativeMode && GunItem.getCurrentAmmo(stack) <= 0) return;
                gun.shoot(player, stack);
            });
            return null;
        }
    }
}
